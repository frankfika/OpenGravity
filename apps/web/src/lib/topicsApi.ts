import type {
  PublicTopicQuestion,
  TopicQuestion,
  TopicQuestions,
  TopicReview,
  TopicSubmission,
  TopicSummary,
  TopicWork,
} from '@secondplanet/shared-types';
import api from './api';

const base = '/api/v1/site/topics';
const topicPath = (key: string) => base + '/' + encodeURIComponent(key);
const questionsPath = (key: string) => topicPath(key) + '/questions';
const worksPath = (key: string) => topicPath(key) + '/works';
const workPath = (key: string, workId: string) => worksPath(key) + '/' + encodeURIComponent(workId);

export interface TopicWorkHelpItem {
  workId: string;
  version: number;
}

export const topicsApi = {
  async list() {
    return (await api.get<TopicSummary[]>(base)).data;
  },
  async questions(key: string) {
    return (await api.get<TopicQuestions>(questionsPath(key), { timeout: 15_000 })).data;
  },
  async create(key: string, body: PublicTopicQuestion) {
    return (await api.post<TopicQuestion>(questionsPath(key), body, { timeout: 15_000 })).data;
  },
  async works(key: string) {
    return (await api.get<TopicWork[]>(worksPath(key), { timeout: 15_000 })).data;
  },
  async myWorks(key: string) {
    return (await api.get<TopicWork[]>(worksPath(key) + '/mine', { timeout: 15_000 })).data;
  },
  async reviewWorks(key: string) {
    return (await api.get<TopicWork[]>(worksPath(key) + '/review', { timeout: 15_000 })).data;
  },
  async submitWork(key: string, body: TopicSubmission) {
    return (await api.post<TopicWork>(worksPath(key), body, { timeout: 15_000 })).data;
  },
  async reviewWork(key: string, workId: string, body: TopicReview) {
    return (await api.post<TopicWork>(workPath(key, workId) + '/review', body, { timeout: 15_000 })).data;
  },
  async takedownWork(key: string, workId: string, body: { version: number; reason: string }) {
    await api.post<void>(workPath(key, workId) + '/takedown', body, { timeout: 15_000 });
  },
  async myHelpfulWorks(key: string) {
    return (await api.get<TopicWorkHelpItem[]>(worksPath(key) + '/help', { timeout: 15_000 })).data;
  },
  async helpWork(key: string, workId: string, body: { version: number; helpful: boolean }) {
    return (await api.post<{ helpful: boolean }>(workPath(key, workId) + '/help', body, { timeout: 15_000 })).data;
  },
};
