type PhotoArrowProps = {
    direction: 'previous' | 'next'
    onClick: () => void
}

/** Round button over the edge of a photo. Dark in both themes so it shows on any picture. */
export default function PhotoArrow({ direction, onClick }: PhotoArrowProps) {
    const isPrevious = direction === 'previous'
    return (
        <button
            type="button"
            onClick={onClick}
            aria-label={isPrevious ? 'Previous photo' : 'Next photo'}
            title={isPrevious ? 'Previous' : 'Next'}
            className={`absolute top-1/2 z-10 grid h-12 w-12 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-black/75 text-white ring-1 ring-white/40 hover:bg-black ${isPrevious ? 'left-3' : 'right-3'}`}
        >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="h-6 w-6">
                <path d={isPrevious ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
            </svg>
        </button>
    )
}
