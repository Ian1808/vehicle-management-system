type StageColor = {
    /** Solid fill for bars, dots and selected filters. */
    solid: string
    /** Tinted background with readable text, for labels. */
    soft: string
    /** Pale panel behind a vehicle's header. */
    panel: string
}

const NEUTRAL: StageColor = {
    solid: 'bg-slate-500 dark:bg-slate-400',
    soft: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
    panel: 'border-slate-300 bg-slate-100 dark:border-slate-700 dark:bg-slate-800/50',
}

/** One colour per repair stage, used everywhere a stage is shown. Always paired with the stage name. */
const STAGE_COLORS: Record<string, StageColor> = {
    intake: NEUTRAL,
    pending_before_photos: {
        solid: 'bg-amber-500 dark:bg-amber-400',
        soft: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
        panel: 'border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40',
    },
    in_repair: {
        solid: 'bg-blue-600 dark:bg-blue-400',
        soft: 'bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200',
        panel: 'border-blue-200 bg-blue-50 dark:border-blue-800 dark:bg-blue-950/40',
    },
    pending_after_photos: {
        solid: 'bg-pink-600 dark:bg-pink-400',
        soft: 'bg-pink-100 text-pink-900 dark:bg-pink-950 dark:text-pink-200',
        panel: 'border-pink-200 bg-pink-50 dark:border-pink-800 dark:bg-pink-950/40',
    },
    completed: {
        solid: 'bg-teal-500 dark:bg-teal-400',
        soft: 'bg-teal-100 text-teal-900 dark:bg-teal-950 dark:text-teal-200',
        panel: 'border-teal-200 bg-teal-50 dark:border-teal-800 dark:bg-teal-950/40',
    },
    road_ready: {
        solid: 'bg-green-700 dark:bg-green-500',
        soft: 'bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-200',
        panel: 'border-green-300 bg-green-50 dark:border-green-800 dark:bg-green-950/40',
    },
    scrapped: {
        solid: 'bg-zinc-700 dark:bg-zinc-300',
        soft: 'bg-zinc-700 text-white dark:bg-zinc-300 dark:text-zinc-900',
        panel: 'border-zinc-400 bg-zinc-200 dark:border-zinc-600 dark:bg-zinc-800',
    },
}

export function stageColor(status: string | null | undefined): StageColor {
    return STAGE_COLORS[status ?? ''] ?? NEUTRAL
}
