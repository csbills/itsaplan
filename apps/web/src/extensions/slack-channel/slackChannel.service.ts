'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getSlackChannel, updateSlackChannel, type SlackChannelInput } from './slackChannel.api';

const slackChannelKey = (projectKey: string) => ['slackChannel', projectKey] as const;

export function useSlackChannelQuery(projectKey: string) {
  return useQuery({
    queryKey: slackChannelKey(projectKey),
    queryFn: () => getSlackChannel(projectKey),
  });
}

export function useUpdateSlackChannel(projectKey: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SlackChannelInput) => updateSlackChannel(projectKey, input),
    onSuccess: (data) => qc.setQueryData(slackChannelKey(projectKey), data),
  });
}
