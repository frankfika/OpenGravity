"use strict";
// ==================== Common Types ====================
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.NOTIFICATION_TYPES = exports.DEFAULT_LEARNING_PREFERENCES = exports.LEARNING_LANGUAGES = exports.LEARNING_GOAL_TYPES = exports.LEARNING_DEPTHS = exports.LEARNING_EXPLANATION_STYLES = exports.LearningPreferencesSchema = exports.EditableCoursePlanSchema = void 0;
exports.registrationContactKind = registrationContactKind;
exports.normalizeRegistrationContact = normalizeRegistrationContact;
exports.registrationContactError = registrationContactError;
__exportStar(require("./ai-personal-courses"), exports);
// Keep runtime schemas as explicit exports. Vite's CommonJS interop cannot
// reliably discover names that TypeScript emits through __exportStar.
var ai_personal_course_schema_1 = require("./ai-personal-course-schema");
Object.defineProperty(exports, "EditableCoursePlanSchema", { enumerable: true, get: function () { return ai_personal_course_schema_1.EditableCoursePlanSchema; } });
Object.defineProperty(exports, "LearningPreferencesSchema", { enumerable: true, get: function () { return ai_personal_course_schema_1.LearningPreferencesSchema; } });
// 学习偏好枚举 + 缺省值 —— 唯一事实源 (API DTO / service 都从这里取)
var ai_personal_course_schema_2 = require("./ai-personal-course-schema");
Object.defineProperty(exports, "LEARNING_EXPLANATION_STYLES", { enumerable: true, get: function () { return ai_personal_course_schema_2.LEARNING_EXPLANATION_STYLES; } });
Object.defineProperty(exports, "LEARNING_DEPTHS", { enumerable: true, get: function () { return ai_personal_course_schema_2.LEARNING_DEPTHS; } });
Object.defineProperty(exports, "LEARNING_GOAL_TYPES", { enumerable: true, get: function () { return ai_personal_course_schema_2.LEARNING_GOAL_TYPES; } });
Object.defineProperty(exports, "LEARNING_LANGUAGES", { enumerable: true, get: function () { return ai_personal_course_schema_2.LEARNING_LANGUAGES; } });
Object.defineProperty(exports, "DEFAULT_LEARNING_PREFERENCES", { enumerable: true, get: function () { return ai_personal_course_schema_2.DEFAULT_LEARNING_PREFERENCES; } });
// 通知类型 —— 唯一事实源 (API 与 web 共用)
var notifications_1 = require("./notifications");
Object.defineProperty(exports, "NOTIFICATION_TYPES", { enumerable: true, get: function () { return notifications_1.NOTIFICATION_TYPES; } });
/** Legacy contact fields are recognized by their explicit name, never by arbitrary text answers. */
function registrationContactKind(field) {
    if (field.type !== 'text')
        return null;
    const name = `${field.id} ${field.label}`;
    if (/联系方式|微信|wechat|contact/i.test(name))
        return 'contact';
    if (/手机号|手机号码|联系电话|phone|mobile|tel\b/i.test(name))
        return 'phone';
    if (/邮箱|邮件|email/i.test(name))
        return 'email';
    return null;
}
function normalizeRegistrationContact(value) {
    const compact = value.trim().replace(/[\s()-]/g, '');
    return /^(?:\+?86)?1[3-9]\d{9}$/.test(compact) ? compact.replace(/^\+?86(?=1\d{10}$)/, '') : value.trim().toLowerCase();
}
function registrationContactError(field, value) {
    const kind = registrationContactKind(field);
    if (!kind || value == null || value === '')
        return null;
    if (typeof value !== 'string')
        return `${field.label}必须是文本`;
    const text = value.trim();
    const phone = /^(?:\+?86)?1[3-9]\d{9}$/.test(text.replace(/[\s()-]/g, ''));
    const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text) && text.length <= 254;
    const wechat = /^[a-zA-Z][a-zA-Z0-9_-]{5,19}$/.test(text);
    if (kind === 'phone' && !phone)
        return '请填写有效的 11 位手机号，可带 +86 区号';
    if (kind === 'email' && !email)
        return '请填写有效的邮箱，例如 name@example.com';
    if (kind === 'contact' && !phone && !wechat)
        return '请填写有效手机号或微信号（6–20 位，字母开头，可含数字、下划线或减号）';
    return null;
}
__exportStar(require("./discovery"), exports);
__exportStar(require("./topics"), exports);
__exportStar(require("./explainer"), exports);
