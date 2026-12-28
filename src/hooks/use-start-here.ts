import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { getStartHere, saveStartHere } from '@/lib/start-here.functions';

export const startHereOptions = queryOptions({ queryKey: ['start-here'], queryFn: () => getStartHere(), staleTime: 30000 });
type StartHere = Awaited<ReturnType<typeof getStartHere>>;

export function useSaveStartHere() {
  const qc = useQueryClient();
  const save = useServerFn(saveStartHere);
  return useMutation({
    mutationFn: (patch: { done?: string[]; dismissed?: boolean }) => save({ data: patch }),
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: ['start-here'] });
      const before = qc.getQueryData<StartHere>(['start-here']);
      if (before) qc.setQueryData<StartHere>(['start-here'], { ...before, ...(patch.done ? { done: patch.done as StartHere['done'] } : {}), ...(patch.dismissed !== undefined ? { dismissed: patch.dismissed } : {}) });
      return { before };
    },
    onError: (_e, _p, ctx) => { if (ctx?.before) qc.setQueryData(['start-here'], ctx.before); toast.error('Could not save your progress. Please try again.'); },
    onSettled: () => { void qc.invalidateQueries({ queryKey: ['start-here'] }); },
  });
}
