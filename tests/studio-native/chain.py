import http.client
import json
import os
import pathlib
import ssl
import stat
import sys
import tempfile
from time import perf_counter
from urllib.parse import urlsplit
from uuid import uuid4

SIP_QUERY = "GravityFixture"
MAX_PROBE_BYTES = 16 * 1024
LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1"}


class CheckError(Exception):
    """Sanitized failure marker containing only static step/status tags."""

    def __init__(self, tag: str):
        super().__init__(tag)
        self.tag = tag


def require(cond: bool, tag: str) -> None:
    if not cond:
        raise CheckError(tag)


def load_isolated_probe(probe_path_str: str) -> dict:
    require(isinstance(probe_path_str, str) and os.path.isabs(probe_path_str), "probe_not_absolute")
    try:
        st = os.lstat(probe_path_str)
    except OSError:
        raise CheckError("probe_missing")
    require(not stat.S_ISLNK(st.st_mode) and stat.S_ISREG(st.st_mode), "probe_not_regular_file")
    if hasattr(os, "getuid"):
        require(st.st_uid == os.getuid(), "probe_wrong_owner")
    require((stat.S_IMODE(st.st_mode) & 0o077) == 0, "probe_not_private")
    require(0 < st.st_size <= MAX_PROBE_BYTES, "probe_size_invalid")

    try:
        creds = json.loads(pathlib.Path(probe_path_str).read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError):
        raise CheckError("probe_invalid_json")

    require(isinstance(creds, dict), "probe_not_object")
    endpoint = creds.get("endpoint")
    token = creds.get("token")
    require(isinstance(endpoint, str) and len(endpoint.strip()) > 0, "probe_missing_endpoint")
    require(isinstance(token, str) and len(token.strip()) > 0, "probe_missing_token")
    if "query" in creds:
        require(creds["query"] == SIP_QUERY, "probe_non_synthetic_query")

    parsed = urlsplit(endpoint)
    require(parsed.scheme in ("http", "https"), "probe_invalid_scheme")
    require(parsed.hostname in LOOPBACK_HOSTS, "probe_non_loopback_endpoint")
    require(parsed.username is None and parsed.password is None and parsed.fragment == "", "probe_endpoint_disallowed_parts")
    try:
        port = parsed.port
    except ValueError:
        raise CheckError("probe_invalid_port")
    if port is not None:
        require(1 <= port <= 65535, "probe_invalid_port")

    return {"endpoint": endpoint, "token": token}


def main() -> None:
    step = "init"
    try:
        sys.path.insert(0, str(pathlib.Path.cwd()))
        from contracts.studio.sip_host import SipHost
        from contracts.topics import Owner
        from packages.core.studio.delivery import WorkDelivery
        from packages.core.studio.transport import StudioTransport
        from packages.data.studio.drafts import Conflict, Drafts

        step = "load-config"
        cfg = json.load(sys.stdin)
        cafile = cfg.get("cafile")
        require(isinstance(cafile, str) and os.path.isabs(cafile), "cafile_invalid")
        ca_stat = os.lstat(cafile)
        require(not stat.S_ISLNK(ca_stat.st_mode) and stat.S_ISREG(ca_stat.st_mode), "cafile_not_regular")

        tls = ssl.create_default_context(cafile=cafile)
        server = urlsplit(cfg["base"])
        require(server.scheme == "https" and server.hostname == "127.0.0.1" and bool(server.port), "base_not_local_https")

        site_works_path = "/api/v1/site/topics/studio/works"

        def call(actor, route="", payload=None, expected=200, label="site"):
            conn = http.client.HTTPSConnection(server.hostname, server.port, timeout=5, context=tls)
            try:
                headers = {"Content-Type": "application/json"}
                if actor is not None:
                    headers["Authorization"] = "Bearer " + cfg["tokens"][actor]
                conn.request(
                    "GET" if payload is None else "POST",
                    site_works_path + route,
                    None if payload is None else json.dumps(payload),
                    headers,
                )
                resp = conn.getresponse()
                body = resp.read()
                require(resp.status == expected, f"{label}_status_{resp.status}_expected_{expected}")
                if payload is None and expected == 200:
                    require("no-store" in resp.getheader("Cache-Control", ""), f"{label}_missing_no_store")
                return json.loads(body) if resp.status != 204 else None
            finally:
                conn.close()

        def verify_raw(method, target, header_pairs, expected, label, check_no_store=False):
            conn = http.client.HTTPSConnection(server.hostname, server.port, timeout=5, context=tls)
            try:
                conn.putrequest(method, "/api/v1/" + target)
                for key, value in header_pairs:
                    conn.putheader(key, value)
                if method == "POST":
                    conn.putheader("Content-Length", "0")
                conn.endheaders()
                resp = conn.getresponse()
                body = resp.read()
                require(resp.status == expected, f"{label}_status_{resp.status}_expected_{expected}")
                if check_no_store and expected == 200:
                    require("no-store" in resp.getheader("Cache-Control", ""), f"{label}_missing_no_store")
                return json.loads(body) if resp.status == 200 and body else None
            finally:
                conn.close()

        def verify(method, target, token, expected, label, check_no_store=False):
            return verify_raw(
                method,
                target,
                [("Authorization", "Bearer " + token)],
                expected,
                label,
                check_no_store=check_no_store,
            )

        def materials(db_path):
            start = perf_counter()
            creds = load_isolated_probe(cfg["probe"])
            host = SipHost(db_path, lambda **kw: dict(allow=True, endpoint=creds["endpoint"], token=creds["token"]))
            view = host.request(dict(pid=1, action="open"))["view"]

            def act(action, **kw):
                return host.request(dict(pid=1, action=action, view=view, **kw))

            try:
                require(len(act("connect")["tools"]) == 3, "sip_tools_count")
                require(act("list", query="") == [], "sip_sqlite_not_empty_before_import")
                highlights = act("highlights", query=SIP_QUERY)
                require(bool(highlights), "sip_highlights_empty")
                search = act("search", query=SIP_QUERY)
                article_id = next((item["id"] for item in search if item.get("article")), None)
                require(article_id is not None, "sip_no_article_hit")
                doc = act("document", id=article_id)
                require(bool(doc), "sip_document_empty")
                ticket = act("preview", ids=[doc[0]["id"]])["ticket"]
                require(act("import", ticket=ticket)["count"] == 1, "sip_import_count")
                rows = act("list", query=SIP_QUERY)
                require(bool(rows), "sip_list_empty")
                row = rows[0]
                quote = act("quote", ids=[row["id"]])[0]["text"]
                require(isinstance(quote, str) and len(quote.strip()) > 0, "sip_quote_empty")
                act("remove", id=row["id"])
                require(act("list", query="") == [], "sip_delete_failed")
                act("disconnect")
                print(
                    "PASS real Sip MCP",
                    len(search),
                    "hits",
                    len(highlights),
                    "highlights",
                    len(doc),
                    "paragraphs, selection -> SQLite -> quote -> deletion",
                    round(1000 * (perf_counter() - start), 1),
                    "ms",
                )
                return quote
            finally:
                creds.clear()
                try:
                    act("disconnect")
                except Exception:
                    pass
                try:
                    act("leave")
                except Exception:
                    pass

        class Local(StudioTransport):
            posts = 0

            def post(self, topic, body):
                self.posts += 1
                result = super().post(topic, body)
                if self.posts == 1:
                    raise TimeoutError()
                return result

        with tempfile.TemporaryDirectory() as temp:
            db_path = pathlib.Path(temp) / "local.db"

            def opening():
                return Drafts(db_path, cfg["base"], Owner(cfg["ids"][0], "project", "studio"))

            store = opening()

            step = "sip-materials"
            quote = materials(db_path)

            step = "local-draft-copy"
            local = Drafts(db_path, cfg["base"], Owner("local-device", "project", "private"))
            original = local.create(quote)
            copy_id = store.copy_local(original, 1, approved=True)
            require(store.copy_local(original, 1, approved=True) == copy_id, "draft_copy_not_idempotent")
            require(store.read(copy_id)["text"] == local.read(original)["text"] == quote, "draft_copy_mismatch")

            step = "delivery-timeout-reconcile"
            site = Local(cfg["base"], cfg["device"], store.scope, cfg["repo"], context=tls)

            def engine():
                return WorkDelivery(opening(), cfg["repo"], site)

            first, second, wid = [str(uuid4()) for _ in range(3)]
            snapshot = dict(
                title="合成讲解",
                byline="合成作者",
                scenes=[dict(heading="实验", text=store.read(copy_id)["text"])],
                questionNumbers=[],
                allowRemix=True,
                confirmPublic=True,
            )
            require(engine().send(wid, 0, snapshot, request_id=first, approved=True) is None, "expected_lost_response")
            require(len(opening().pending()) == 1 and site.posts == 1, "pending_after_timeout")
            require(call(None, label="public_empty_before_publish") == [], "public_not_empty")
            call(2, "/receipts/" + first, expected=404, label="other_user_receipt_404")
            receipt_v1 = engine().reconcile(first)
            require(receipt_v1["version"] == 1 and site.posts == 1, "reconcile_v1")

            step = "review-revision-publish"
            call(1, "/" + wid + "/review", dict(version=1, decision="return", note="补充证据"), 201, label="review_return")
            store.review(first, "returned")
            site._repository = "user/example/renamed"
            try:
                engine().send(wid, 1, snapshot, request_id=second, approved=True)
            except Conflict:
                pass
            else:
                raise CheckError("repo_mismatch_not_rejected")
            require(site.posts == 1, "repo_mismatch_sent_post")
            site._repository = cfg["repo"]

            snapshot["scenes"][0]["text"] = "修订后的正文"
            receipt_v2 = engine().send(wid, 1, snapshot, request_id=second, approved=True)
            require(receipt_v2["version"] == 2 and site.posts == 2, "send_v2")
            call(0, "", dict(snapshot, workId=wid, requestId=str(uuid4()), baseVersion=1), 409, label="stale_base_409")
            call(1, "/" + wid + "/review", dict(version=2, decision="publish"), 201, label="review_publish")
            store.review(second, "published")
            public_list = call(None, label="public_after_publish")
            require(len(public_list) == 1 and public_list[0]["version"] == 2, "public_v2")
            require(engine().reconcile(first) == receipt_v1, "historical_receipt_v1_changed")

            step = "feedback-takedown"
            call(2, "/" + wid + "/help", dict(version=2, helpful=True), 201, label="reader_help")
            for actor, code in [(2, 403), (1, 204), (1, 204)]:
                call(actor, "/" + wid + "/takedown", dict(version=2, reason="合成演练"), code, label="takedown")
            require(call(None, label="public_after_takedown") == [], "public_not_cleared_after_takedown")
            require(engine().reconcile(second) == receipt_v2, "receipt_v2_after_takedown")
            require(bool(site.mine("studio")), "device_mine_empty")

            step = "identity-separation-and-revocation"
            me = verify("GET", "studio/me", cfg["device"], 200, "device_me_valid", check_no_store=True)
            require(me["userId"] == cfg["ids"][0] and me["sessionId"] == cfg["sessionId"], "device_me_identity_mismatch")
            devices = verify("GET", "auth/studio-devices", cfg["tokens"][0], 200, "site_list_devices", check_no_store=True)
            require(any(d.get("id") == cfg["sessionId"] for d in devices), "site_device_list_missing_session")

            # Site JWT must be rejected on all device endpoints.
            for method, target, label in [
                ("GET", "studio/me", "jwt_on_studio_me"),
                ("GET", "studio/topics/studio/works/mine", "jwt_on_studio_mine"),
                ("GET", "studio/topics/studio/works/receipts/" + first, "jwt_on_studio_receipt"),
                ("POST", "studio/topics/studio/works", "jwt_on_studio_submit"),
            ]:
                verify(method, target, cfg["tokens"][0], 401, label)

            # Device opaque token must be rejected on all site JWT endpoints.
            for method, target, label in [
                ("GET", "site/topics/studio/works/mine", "device_on_site_mine"),
                ("GET", "site/topics/studio/works/receipts/" + first, "device_on_site_receipt"),
                ("GET", "auth/studio-devices", "device_on_site_devices_list"),
                ("DELETE", "auth/studio-devices/" + cfg["sessionId"], "device_on_site_devices_revoke"),
            ]:
                verify(method, target, cfg["device"], 401, label)

            # Mixed credentials (Bearer + Cookie, or duplicate Authorization headers) must be rejected.
            verify_raw(
                "GET",
                "studio/me",
                [("Authorization", "Bearer " + cfg["device"]), ("Cookie", "access_token=" + cfg["tokens"][0])],
                401,
                "mixed_cookie_on_studio_me",
            )
            verify_raw(
                "GET",
                "studio/topics/studio/works/mine",
                [("Authorization", "Bearer " + cfg["device"]), ("Cookie", "access_token=" + cfg["tokens"][0])],
                401,
                "mixed_cookie_on_studio_mine",
            )
            verify_raw(
                "GET",
                "studio/me",
                [("Authorization", "Bearer " + cfg["device"]), ("Authorization", "Bearer " + cfg["tokens"][0])],
                401,
                "duplicate_auth_on_studio_me",
            )
            verify_raw(
                "GET",
                "site/topics/studio/works/receipts/" + first,
                [("Authorization", "Bearer " + cfg["tokens"][0]), ("Authorization", "Bearer " + cfg["device"])],
                401,
                "duplicate_auth_on_site_receipt",
            )

            # Another user cannot revoke author's device session.
            verify("DELETE", "auth/studio-devices/" + cfg["sessionId"], cfg["tokens"][2], 204, "other_user_revoke_noop")
            verify("GET", "studio/me", cfg["device"], 200, "device_still_valid_after_other_revoke", check_no_store=True)

            # Author revokes own device session -> all device routes return 401, site JWT remains valid.
            verify("DELETE", "auth/studio-devices/" + cfg["sessionId"], cfg["tokens"][0], 204, "author_revoke")
            for method, target, label in [
                ("GET", "studio/me", "revoked_studio_me"),
                ("GET", "studio/topics/studio/works/mine", "revoked_studio_mine"),
                ("GET", "studio/topics/studio/works/receipts/" + first, "revoked_studio_receipt"),
                ("POST", "studio/topics/studio/works", "revoked_studio_submit"),
            ]:
                verify(method, target, cfg["device"], 401, label)
            verify("GET", "site/topics/studio/works/mine", cfg["tokens"][0], 200, "site_jwt_unaffected", check_no_store=True)

            print("PASS revoke -> blocked identity, receipt and write; strict device/site JWT separation")
            print(
                "PASS Studio SQLite -> device HTTPS -> Nest HTTPS -> MySQL: lost response, restart, receipt, author isolation, revision, conflict, publish, feedback, takedown"
            )
    except CheckError as exc:
        sys.stderr.write(f"FAIL studio-native python step={step} check={exc.tag}\n")
        sys.exit(1)
    except BaseException as exc:
        if isinstance(exc, SystemExit):
            raise
        sys.stderr.write(f"FAIL studio-native python step={step} error={type(exc).__name__}\n")
        sys.exit(1)


if __name__ == "__main__":
    main()
