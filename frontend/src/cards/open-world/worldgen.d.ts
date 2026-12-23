import { ChestSpawn, Landmark, PathSpline, WorldSpec } from './spec'

export const LANDMARK_KINDS: readonly string[]

export function decorateWorld(spec: WorldSpec, seed: number): WorldSpec
export function generateWorld(idea: string): WorldSpec
export function applyDressing(spec: WorldSpec, idea: string): WorldSpec
export function placeLandmarks(spec: WorldSpec, rand: () => number): Landmark[]
export function buildPaths(spec: WorldSpec): PathSpline[]
export function placeChests(spec: WorldSpec, rand: () => number): ChestSpawn[]
export function attachItems(world: WorldSpec, seed: number): WorldSpec
export function attachPass5a(world: WorldSpec): WorldSpec
