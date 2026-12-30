export const STORAGE_KEY: string
export const ONBOARDING_KEY: string
export function shouldShowOnboarding(flag: string | null | undefined): boolean
export function nextOnboardingStep(state: OnboardingState | null): OnboardingState
export const STEPS: { id: string, n: number, label: string, hint: string }[]
export const MOVE_METERS: number
export const GATE_METERS: number

export type OnboardingState = {
    active: boolean
    step: string | null
    done: boolean
    skipped: boolean
}

export function isOnboarded(storage?: Storage | null): boolean
export function markOnboarded(storage?: Storage | null, reason?: string): void
export function startOnboarding(storage?: Storage | null): OnboardingState
export function currentStep(state: OnboardingState | null): { id: string, n: number, label: string, hint: string } | null
export function skipOnboarding(state: OnboardingState | null, storage?: Storage | null): OnboardingState
export function advanceOnboarding(state: OnboardingState | null, event: { type: string } | null, storage?: Storage | null): OnboardingState
export function detectOnboardingEvent(state: OnboardingState | null, snapshot: {
    player?: { x: number, z: number }
    spawn?: { x: number, z: number }
    talked?: boolean
    dialogue?: boolean
    nearby?: string
    interacted?: boolean
    gate?: { x: number, z: number }
    openedGate?: boolean
} | null): { type: string } | null
export function worldGateSpot(): { x: number, z: number }
