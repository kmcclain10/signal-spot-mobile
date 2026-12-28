ALTER TABLE public.profiles
  ADD COLUMN start_here_done text[] NOT NULL DEFAULT '{}',
  ADD COLUMN start_here_dismissed boolean NOT NULL DEFAULT false;