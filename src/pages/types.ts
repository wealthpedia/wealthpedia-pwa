import type { useWealthpediaData } from '../hooks/useWealthpediaData';

export type AppData = NonNullable<ReturnType<typeof useWealthpediaData>>;
