import { Landmark, WorldSpec } from './spec'

export const LANDMARK_KINDS: readonly string[]

export function decorateWorld(spec: WorldSpec, seed: number): WorldSpec
export function generateWorld(idea: string): WorldSpec
export function applyDressing(spec: WorldSpec, idea: string): WorldSpec
export function placeLandmarks(spec: WorldSpec, rand: () => number): Landmark[]
