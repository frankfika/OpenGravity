/** Proposed M3 wire contracts. Capability discovery is required before use. */
export type StudioDeviceScope = 'studio:self:read' | 'studio:works:read' | 'studio:works:submit';
export interface StudioDeviceCapabilitiesV1 {
    protocolVersion: 1;
    deviceLoginEnabled: boolean;
    exactReceiptsEnabled: boolean;
    newSubmissionsEnabled: boolean;
}
/** GET /api/v1/studio/me. Opaque identifiers, never bearer credentials. */
export interface StudioDeviceSessionV1 {
    protocolVersion: 1;
    userId: string;
    sessionId: string;
    scopes: StudioDeviceScope[];
    sessionExpiresAt: string;
}
/** Stable acknowledgement, independent of subsequent reviews or revisions. */
export interface StudioWorkReceiptV1 {
    protocolVersion: 1;
    topicKey: string;
    requestId: string;
    workId: string;
    version: number;
    submittedAt: string;
}
//# sourceMappingURL=studio-device.d.ts.map