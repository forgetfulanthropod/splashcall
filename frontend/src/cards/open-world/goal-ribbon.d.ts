import { OnboardingState } from './onboarding'

export type GoalRibbon = {
    kind: 'hidden' | 'onboarding' | 'quest' | 'gem' | 'gate'
    text: string
    visible: boolean
    step?: string | null
    questId?: string
    gemId?: string
}

export function goalRibbonFor(quest: { title?: string, summary?: string, objectives?: { id: string, text?: string, cond?: { n?: number } }[] } | null, progress: { state?: string, counters?: { [id: string]: { have: number, need: number, done: boolean } } } | null): {
    text: string
    have: number
    need: number
    done: boolean
}

export function nearestGem(
    gems: { id: string, x: number, z: number, alive?: boolean }[] | null | undefined,
    player: { x: number, z: number } | null | undefined,
): { gem: { id: string, x: number, z: number, alive?: boolean }, dist: number } | null

export function selectGoalRibbon(input: {
    hidden?: boolean
    onboarding?: OnboardingState | null
    quest?: { id?: string, title?: string, line?: string, progress?: string, hint?: string } | null
    gems?: { id: string, x: number, z: number, alive?: boolean }[]
    player?: { x: number, z: number }
    gate?: { x: number, z: number }
} | null): GoalRibbon

export function worldGateSpot(): { x: number, z: number }
