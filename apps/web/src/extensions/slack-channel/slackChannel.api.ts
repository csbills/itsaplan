import { request } from '@/lib/api/core/client';

export interface SlackChannel {
  channelId: string | null;
  columnIds: number[];
  connected: boolean;
  lastError: string | null;
}

export interface SlackChannelInput {
  channel: string;
  columnIds: number[];
}

const path = (projectKey: string) => `/projects/${projectKey}/slack-channel`;

export const getSlackChannel = (projectKey: string) => request<SlackChannel>(path(projectKey));

export const updateSlackChannel = (projectKey: string, input: SlackChannelInput) =>
  request<SlackChannel>(path(projectKey), { method: 'PUT', body: JSON.stringify(input) });
