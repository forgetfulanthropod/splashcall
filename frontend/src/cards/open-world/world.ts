import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader'
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils'
import { SkeletonUtils } from 'three/examples/jsm/utils/SkeletonUtils'
import {
    accessoryBone,
    cloneProp,
    findBone,
    makeAccessory,
    makeBolt,
    makeCreature,
    makeGearPiece,
    makeHealthBar,
    makeSlash,
    makeWeapon,
    placeWeaponInHand,
    setFlash,
    setMeleeRangeFlash,
    standOnGround,
    dressAdventurer,
} from './actors'
import {
    applyFoliageLook,
    biomeKind,
    foliageTintFor,
    buildBiomePixels,
    createWorldArt,
    inWater,
    lightingFor,
    makeShoreRim,
    makeWaterSurface,
    varyInstanceColors,
    WorldArtHandle,
} from './art'
import { applyTerrainArt, updateTerrainArt } from './terrain-art'
import { spawnArchitecture, spawnDressingArchitecture, ArchitectureHandle } from './architecture'
import {
    ContactShadowField,
    createContactShadowField,
    createLocalSpeech,
    createRemoteAvatarSystem,
    LocalSpeechHandle,
    RemoteAvatarSystem,
} from './remote-avatars'
import { createWdlRenderer, WdlRenderer, WdlV1 } from './wdl-render'
import { createVfxSystem, VfxSystem } from './vfx'
import { FoliageHandle, spawnFoliage } from './foliage'
import { spawnWildlife, styleGemMesh, WildlifeHandle } from './wildlife'
import { disposeDust, ensureDust, findTraveler, makeTraveler, poseTraveler, puffDust, tickDust } from './traveler'
import { loadLook, lookFromPresence, lookEquals, normalizeAvatarLook } from './avatar-look'
import { clampBubbleRect, ellipsizeName, wrapSpeechText } from './speech-clamp'
import { battleFocusPose, betweenCamera, fadeOpacity, FADE_RAY_RADIUS, pullCamera, segmentHitsSphere, shouldFadeKind, SPAWN_CAM_YAW, SPAWN_PITCH } from './camera'
import {
    COVER_CULL_M,
    LOOK_X,
    LOOK_Z,
    PLAY_RADIUS,
    RIM_START,
    TREE_CULL_M,
    WORLD_GROUND_SEGMENTS,
    WORLD_GROUND_SIZE,
} from './constants'
import { currentPhoneRender } from './phone-render'
import { calmAll, glideStep, GLIDE_FORWARD, GRAVITY, homeMood, JUMP_SPEED, nearestStrike, NpcState, RUN_SPEED, stepNpc, strikeReport, STRIKE_REACH, strikeDamage, WALK_SPEED } from './game'
import { fallenDrawOffset, gemSeatY, settleFallenY, slopeTilt, starSeatY } from './fallen'
import { bindTerrainLayout, pondRimY, pondWaterY, slopeDegrees, slopeGradient, terrainHeight } from './terrain'
import { inSpawnSightCone, updraftLift } from './elevation'
import { cloneFoes, hitNearbyFoes, interactFoe, respawnFoe, scanNearby } from './foes'
import { applyEvent, initRelations, RelationMap, restoreRelations } from './relations'
import {
    ASSET_INFO,
    buildPlacements,
    Placement,
    practiceWorlds,
    sanitizePlacements,
    TEXTURE_SIZE,
    textureSeed,
    WorldSpec,
} from './spec'

const PLAYER_RADIUS = 0.36
const CAM_DIST = 6.4
const CAM_LOOK_Y = 1.32

export type Pose = {
    x: number
    y: number
    z: number
    yaw: number
    anim: number
}

export type WorldInput = {
    keyForward: number
    keyStrafe: number
    keyRun: boolean
    joyX: number
    joyY: number
    jump: boolean
    attack: boolean
    interact: boolean
    lookX: number
    lookY: number
}

export type PlayerState = {
    x: number
    y: number
    z: number
    yaw: number
    health: number
}

export type CombatKit = {
    attack: number
    defense: number
    speed: number
    maxHp: number
}

export type WorldEvent =
    | { type: 'pickup', id: string }
    | { type: 'gem', id: string, value: number }
    | { type: 'talk', npcId: string, name: string, line: string }
    | { type: 'mood', name: string, line: string }
    | { type: 'hit', npcId: string, allies: string[] }
    | { type: 'down', npcId: string }
    | { type: 'chest', id: string, value: number, loot: string }
    | { type: 'combat-start', foeId: string, foeName: string, foeKind: string, x: number, y: number, z: number }

export type WorldStatus = {
    health: number
    maxHealth: number
    respawned: boolean
    hostile: number
    peaceful: number
    nearby: string
    radar: string
    x: number
    z: number
}

export type MountOptions = {
    spec?: WorldSpec
    player?: PlayerState | null
    texturePixels?: Uint8Array | null
    placements?: Placement[] | null
    onReady?: () => void
    onStatus?: (status: WorldStatus) => void
    onEvent?: (event: WorldEvent) => boolean | void
    kit?: CombatKit
    art?: { enemy?: string, weapon?: string } | null
    collectedGems?: string[]
    openedChests?: string[]
    relations?: RelationMap | null
    owtest?: boolean
}

export type OccluderFade = {
    opacity: number
    transparent: boolean
    depthWrite: boolean
}

export type FrameReport = {
    distance: number
    playerHeightRatio: number
    viewportHeight: number
    occluders: OccluderFade[]
}

export type WorldHandle = {
    dispose: () => void
    getPose: () => Pose
    setRemote: (pose: Pose) => void
    getPlayerState: () => PlayerState
    pose: () => { x: number, z: number, yaw: number }
    heal: (amount: number) => void
    setWeaponEquipped: (equipped: boolean) => void
    setLoadout: (worn: { head?: string | null, body?: string | null, weapon?: string | null, offhand?: string | null, accessory?: string | null }, colors?: { [slot: string]: string }) => void
    bark: () => { id: string, name: string, line: string, x: number, y: number } | null
    humans: () => number
    perf: () => { calls: number, triangles: number, frame: number }
    frameTree: () => boolean
    frameTalk: (id?: string) => boolean
    frameBody: (id: string) => boolean
    frameLandmark: (id?: string) => boolean
    focusSpeaker: (id: string | null) => void
    speakerScreen: () => { npcId: string, name: string, head: { x: number, y: number }, feet: { x: number, y: number } } | null
    npcs: () => {
        id: string
        name: string
        archetype: string
        mood: string
        x: number
        z: number
        health: number
        traits: string[]
        home: string
        relationships: { npcId: string, kind: string, strength: number }[]
        facing: number
    }[]
    frameGem: (id?: string) => boolean
    frameReport: () => FrameReport
    livingGems: () => { id: string, item: string, alive: boolean, visible: boolean }[]
    pickups: () => { id: string, item: string, alive: boolean, visible: boolean, x: number, z: number }[]
    gems: () => { total: number, spawns: { id: string, x: number, z: number, value: number, alive: boolean }[] }
    landmarks: () => { id: string, kind: string, x: number, z: number }[]
    biome: () => {
        fog: { color: string, near: number, far: number, density: number }
        palette: { ground: string, foliage: string, sky: string, rock: string, fog: string }
        kits: string[]
        props: { id: string, kind: string, x: number, z: number, yaw: number, scale: number, collide: number, color: string, accent: string }[]
    } | null
    project: (x: number, z: number, lift?: number) => { x: number, y: number, inView: boolean }
    sample: (x: number, y: number) => Promise<{ r: number, g: number, b: number, luma: number }>
    relations: () => RelationMap
    hit: (id: string) => boolean
    advance: (seconds: number) => boolean
    apologize: (id: string) => boolean
    nameplates: () => { id: string, name: string, tag: string, x: number, y: number }[]
    tumbling: () => string[]
    presented: () => number
    seed: () => number
    addPickup: (item: string, x: number, z: number) => void
    addGem: (x: number, z: number, value?: number) => string
    setEscort: (npcId: string | null) => void
    noteTalk: (id: string) => void
    gift: (id: string, reaction?: string) => void
    help: (id: string, delta: number, text?: string) => void
    applyLayer: (patch: WorldSpec, pixels?: Uint8Array | null) => void
    fallenPose: () => { id: string, headY: number, feetY: number, span: number, lying: boolean }[]
    compassTargets: () => { id: string, kind: string, x: number, z: number, bearing: number, distance: number }[]
    gliding: () => boolean
    chests: () => { id: string, x: number, z: number, y: number, gems: number, loot: string, opened: boolean }[]
    openChest: (id?: string) => boolean
    frameChest: (id?: string) => boolean
    talkNpc: (id: string) => boolean
    setPaused: (paused: boolean) => void
    setCombatMode: (active: boolean, opts?: CombatModeDetail | null) => void
    syncCombatFoes: (foes: { id: string, x?: number, z?: number, y?: number, defeated?: boolean }[]) => void
    settleCombatVictory: (ids: string[]) => void
    triggerAidynSpellFx: (spell: string, targetId?: string | null) => void
    getCombatActors: () => { id: string, name: string, kind: string, team: 'player' | 'foe' | 'npc', x: number, y: number, z: number, yaw: number, hp: number, maxHp: number, hostile: boolean, defeated: boolean }[]
    hasCoverBetween: (ax: number, az: number, bx: number, bz: number) => boolean
    getBuildings: () => NonNullable<WorldSpec['buildings']>
    getForestZones: () => NonNullable<WorldSpec['forestZones']>
    getCliffZones: () => NonNullable<WorldSpec['cliffZones']>
    getBridgeSpans: () => NonNullable<WorldSpec['bridgeSpans']>
    getUpdrafts: () => NonNullable<WorldSpec['updrafts']>
    getWildFoes: () => NonNullable<WorldSpec['wildFoes']>
    getTerrainInfo: () => { playRadius: number, minY: number, maxY: number, relief: number, slopeAt: (x: number, z: number) => number }
    setBattleFocus: (targetId: string | null) => void
    applyImpulse: (vx: number, vy: number, vz: number) => void
    hitNearby: (radius: number, damage: number, knockback?: number) => { hits: { id: string, name: string, damage: number, x: number, y: number, z: number, defeated: boolean, stagger: number }[] }
    scanPulse: (radius: number) => {
        chests: { id: string, kind: string, x: number, z: number, distance: number }[]
        gems: { id: string, kind: string, x: number, z: number, distance: number }[]
        shrines: { id: string, kind: string, x: number, z: number, distance: number }[]
        foes: { id: string, kind: string, x: number, z: number, distance: number }[]
        quests: { id: string, kind: string, x: number, z: number, distance: number }[]
    }
    triggerAbilityFx: (abilityId: 'gale' | 'spin' | 'aegis' | 'pulse') => void
    interactWildFoe: (id: string, opts?: { damage?: number, stagger?: number, knockback?: number }) => { hits: { id: string, name: string, damage: number, x: number, y: number, z: number, defeated: boolean, stagger: number }[] }
    upsertRemotePlayer: (player: RemotePlayerInput) => void
    removeRemotePlayer: (id: string) => void
    clearRemotePlayers: () => void
    setWorldPortals: (portals: WorldPortalDef[]) => void
    setWorldAssets: (assets: WorldAssetAttach[]) => void
    setLocalSpeech: (text: string | null) => void
    triggerLocalEmote: (kind: string) => void
    applyWdl: (wdl: WdlV1 | unknown | null) => void
    applyAvatarLook: (look: unknown) => void
    speechBubbles: () => { id: string, text: string, left: number, top: number, width: number, height: number }[]
    nameplateRects: () => { id: string, name: string, left: number, top: number, width: number, height: number }[]
    remoteSceneIds: () => string[]
    remotePlayers: () => { id: string, name: string, x: number, y: number, z: number, emote: string | null }[]
    worldGate: () => { x: number, z: number }
    placeAt: (x: number, z: number) => void
}

export type RemotePlayerInput = {
    id: string
    name?: string
    color?: string | number
    x: number
    y?: number
    z: number
    yaw: number
    anim?: number
    moving?: boolean
    emote?: string | null
    emoteAt?: number
    chat?: string | null
    isHost?: boolean
    look?: { color?: string, accent?: string, parts?: { hat?: string, face?: string, tunic?: string } } | null
    avatar?: { color?: string, accent?: string, parts?: { hat?: string, face?: string, tunic?: string } } | null
    body?: string
    hat?: string
    tunic?: string
    face?: string
}

export type WorldPortalDef = {
    id: string
    kind?: string
    name?: string
    x: number
    y?: number
    z: number
    yaw?: number
    targetWorld?: string
    trigger?: { on: string, action: string, value?: string }
}

export type WorldAssetAttach = {
    id: string
    attachTo?: 'prop' | 'sign' | 'sky' | 'terrain'
    dataUrl?: string
    url?: string
    mimeType?: string
}

export type { RemotePlayerState } from './remote-avatars'
export type { WdlV1 } from './wdl-render'

type CombatModeDetail = {
    ringCenter?: { x: number, z: number }
    ringRadius?: number
    closeCombat?: boolean
    targetId?: string | null
    mode?: string
    targetMode?: 'melee' | 'ranged' | 'magic'
    player?: { x: number, y?: number, z: number, facing?: number }
    foes?: { id: string, name?: string, x?: number, y?: number, z?: number, facing?: number, defeated?: boolean }[]
}

type Circle = { x: number, z: number, r: number }
type FadeSlot = {
    mesh: THREE.InstancedMesh
    index: number
    saved: THREE.Matrix4
    clone: THREE.Mesh
}
const hiddenInstance = new THREE.Matrix4().makeScale(0, 0, 0)
type AnimName = 'idle' | 'walk' | 'run' | 'jump'
type ClipSet = {
    idle: THREE.AnimationAction
    walk: THREE.AnimationAction
    run: THREE.AnimationAction
    jumpStart: THREE.AnimationAction
    jumpLoop: THREE.AnimationAction
    jumpLand: THREE.AnimationAction
}

const ANIM_INDEX: Record<AnimName, number> = { idle: 0, walk: 1, run: 2, jump: 3 }

const PLAYER_MAX_HEALTH = 100
const cullDummy = new THREE.Object3D()

let keptRenderer: { canvas: HTMLCanvasElement, renderer: THREE.WebGLRenderer } | null = null

function rendererFor(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
    if (keptRenderer != null && keptRenderer.canvas === canvas) return keptRenderer.renderer
    if (keptRenderer != null) keptRenderer.renderer.dispose()
    const renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: false,
        alpha: false,
        powerPreference: 'high-performance',
    })
    keptRenderer = { canvas, renderer }
    return renderer
}

export function mountWorld(
    canvas: HTMLCanvasElement,
    input: WorldInput,
    onReadyOrOptions?: (() => void) | MountOptions
): WorldHandle {
    const options: MountOptions = typeof onReadyOrOptions === 'function'
        ? { onReady: onReadyOrOptions }
        : (onReadyOrOptions == null ? {} : onReadyOrOptions)
    let spec: WorldSpec = options.spec == null ? practiceWorlds()[0] : options.spec
    const mountedSeed = typeof spec.seed === 'number' ? spec.seed : 0
    const onReady = options.onReady == null ? (): void => undefined : options.onReady
    const placements = options.placements == null
        ? buildPlacements(spec)
        : sanitizePlacements(options.placements, spec)
    const texturePixels = options.texturePixels != null && options.texturePixels.byteLength === TEXTURE_SIZE * TEXTURE_SIZE * 4
        ? options.texturePixels
        : buildBiomePixels(spec, textureSeed(spec))
    bindTerrainLayout(spec)
    const heightAt = (x: number, z: number): number => terrainHeight(x, z, spec.hills)
    const rangedWeapon = spec.weapon.type === 'bow' || spec.weapon.type === 'blaster'

    let disposed = false
    let raf = 0
    let pendingLoads = 1
    delete canvas.dataset.ready

    const renderer = rendererFor(canvas)
    const mobileGpu = isMobileGpu()
    const renderProfile = currentPhoneRender(WORLD_GROUND_SEGMENTS)
    renderer.setPixelRatio(renderProfile.pixelRatio)
    renderer.outputEncoding = THREE.sRGBEncoding
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.92
    renderer.shadowMap.enabled = renderProfile.shadows
    renderer.shadowMap.type = mobileGpu ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap
    const scene = new THREE.Scene()
    const dressFog = spec.dressing != null ? spec.dressing.fog : null
    const look = lightingFor(biomeKind(spec))
    const fogColor = new THREE.Color(dressFog != null ? dressFog.color : spec.palette.fog).convertSRGBToLinear()
    scene.fog = new THREE.Fog(fogColor, dressFog != null ? dressFog.near : look.fogNear, dressFog != null ? dressFog.far : look.fogFar)
    scene.background = fogColor

    const camera = new THREE.PerspectiveCamera(58, 1, 0.12, 1100)
    const clock = new THREE.Clock()

    const hemi = new THREE.HemisphereLight(look.hemiSky, look.hemiGround, look.hemiIntensity)
    hemi.color.convertSRGBToLinear()
    hemi.groundColor.convertSRGBToLinear()
    scene.add(hemi)
    const ambient = new THREE.AmbientLight(0xfff1d6, look.ambient)
    ambient.color.convertSRGBToLinear()
    scene.add(ambient)
    const sun = new THREE.DirectionalLight(look.sun, look.sunIntensity)
    sun.color.convertSRGBToLinear()
    sun.castShadow = renderProfile.shadows
    sun.shadow.mapSize.set(mobileGpu ? 512 : 1024, mobileGpu ? 512 : 1024)
    sun.shadow.bias = -0.00028
    sun.shadow.normalBias = 0.05
    sun.shadow.radius = 2.4
    sun.shadow.camera.near = 1
    sun.shadow.camera.far = 48
    sun.shadow.camera.left = -16
    sun.shadow.camera.right = 16
    sun.shadow.camera.top = 16
    sun.shadow.camera.bottom = -16
    scene.add(sun)
    scene.add(sun.target)

    const landmarkList = Array.isArray(spec.landmarks) ? spec.landmarks : []
    const waterMarks = landmarkList.map(mark => ({ id: mark.id, kind: mark.kind, x: mark.x, z: mark.z, r: mark.r }))
    const ground = makeGround(spec, texturePixels, waterMarks, renderProfile.groundSegments)
    scene.add(ground)
    const art = createWorldArt(scene, spec, waterMarks, heightAt)
    if (mobileGpu) {
        if (art.particles != null) art.particles.points.visible = false
        const clouds = scene.getObjectByName('cumulus-clouds')
        if (clouds != null) clouds.visible = false
    }
    const sky = art.sky
    const sunDir = new THREE.Vector3(0.38, 0.78, 0.32).normalize()

    const colliders: Circle[] = []
    const spawn = options.player
    const spawnX = spawn == null ? 0 : clamp(spawn.x, -PLAY_RADIUS + 1, PLAY_RADIUS - 1)
    const spawnZ = spawn == null ? 0 : clamp(spawn.z, -PLAY_RADIUS + 1, PLAY_RADIUS - 1)
    const pos = new THREE.Vector3(spawnX, heightAt(spawnX, spawnZ), spawnZ)
    const kit: CombatKit = options.kit == null
        ? { attack: spec.weapon.damage, defense: 0, speed: 0, maxHp: PLAYER_MAX_HEALTH }
        : options.kit
    let health = spawn == null ? PLAYER_MAX_HEALTH : clamp(spawn.health, 1, PLAYER_MAX_HEALTH)
    let seenMax = kit.maxHp
    let hurtWait = 0
    let attackWait = 0
    let swing = 0
    let statusHealth = -1
    let statusMax = -1
    let statusHostile = -1
    let statusPeaceful = -1
    let statusNearby = ''
    let statusRadar = ''
    let statusX = Number.NaN
    let statusZ = Number.NaN
    let respawnPulse = false
    const weaponPivot = makeWeapon(spec.weapon)
    placeWeaponInHand(weaponPivot)
    weaponPivot.visible = false
    let weaponEquipped = false
    let playerRoot: THREE.Object3D | null = null
    let localLook = loadLook()
    const wornGear: { [slot: string]: THREE.Object3D | null } = { head: null, body: null, weapon: null, offhand: null, accessory: null }
    const reduceMotion = prefersReducedMotion()
    let dayClock = 0
    if (options.art != null && options.art.weapon) dressWeapon(weaponPivot, options.art.weapon)
    const slash = makeSlash('#ffcc33')
    let playerFlashed = false
    let swingArmed = false
    let vy = 0
    let vx = 0
    let vz = 0
    let grounded = true
    let battleFocusId: string | null = null
    let battleBlend = 0
    let combatMode = false
    let combatClose = false
    let combatTargetId: string | null = null
    let combatTurn = ''
    let combatTargetMode: 'melee' | 'ranged' | 'magic' = 'melee'
    let combatRing: { x: number, z: number, radius: number } | null = null
    let combatRingRoot: THREE.Group | null = null
    let combatFlash: THREE.Mesh | null = null
    let meleeFlashRoot: THREE.Object3D | null = null
    const combatStarted: { [id: string]: boolean } = {}
    const wildFoes = cloneFoes(Array.isArray(spec.wildFoes) ? spec.wildFoes : [])
    const foeRoots: { [id: string]: THREE.Group } = {}
    const foeRespawn: { [id: string]: number } = {}
    const abilityFx: { mesh: THREE.Mesh, life: number }[] = []
    let scanRing: THREE.Mesh | null = null
    let scanLife = 0
    let coyote = 0
    let jumpBuffer = 0
    const savedYaw = spawn != null && Number.isFinite(spawn.yaw) ? spawn.yaw : null
    let camYaw = savedYaw == null ? SPAWN_CAM_YAW : savedYaw - Math.PI
    let camPitch = savedYaw == null ? SPAWN_PITCH : 0.32
    let facing = savedYaw == null ? camYaw + Math.PI : savedYaw
    let snapCam = true
    let anim: AnimName = 'idle'
    let jumpPhase: 'none' | 'start' | 'air' | 'land' = 'none'
    let jumpHeld = false
    let glidingNow = false
    const onJumpDown = (event: KeyboardEvent): void => {
        if (event.code === 'Space') jumpHeld = true
    }
    const onJumpUp = (event: KeyboardEvent): void => {
        if (event.code === 'Space') jumpHeld = false
    }
    const onJumpPointer = (event: PointerEvent): void => {
        const target = event.target
        if (!(target instanceof Element)) return
        if (target.closest('[data-control="jump"]') == null) return
        jumpHeld = event.type !== 'pointerup' && event.type !== 'pointercancel'
    }
    window.addEventListener('keydown', onJumpDown)
    window.addEventListener('keyup', onJumpUp)
    window.addEventListener('pointerdown', onJumpPointer)
    window.addEventListener('pointerup', onJumpPointer)
    window.addEventListener('pointercancel', onJumpPointer)

    const localRoot = new THREE.Group()
    localRoot.scale.setScalar(spec.player.scale)
    localRoot.add(slash)
    scene.add(localRoot)
    let localMixer: THREE.AnimationMixer = null
    let localClips: ClipSet = null
    let localCurrent: keyof ClipSet = 'idle'

    const remoteRoot = new THREE.Group()
    remoteRoot.visible = false
    scene.add(remoteRoot)
    let remoteMixer: THREE.AnimationMixer = null
    let remoteClips: ClipSet = null
    let remoteCurrent: keyof ClipSet = 'idle'
    let remoteFrom: Pose = { x: 0, y: 0, z: 0, yaw: 0, anim: 0 }
    let remoteTo: Pose = { x: 0, y: 0, z: 0, yaw: 0, anim: 0 }
    let remoteStart = 0
    let remoteHas = false

    let portalDefs: WorldPortalDef[] = []
    let portalCooldown = 0
    let portalHandler: ((portal: WorldPortalDef) => void) | null = null
    let assetRoot: THREE.Group | null = null
    const textureLoader = new THREE.TextureLoader()

    function upsertRemotePlayer(player: RemotePlayerInput): void {
        ensureRemotes().upsert(player)
        syncNameplateOverlay()
    }

    function removeRemotePlayer(id: string): void {
        if (typeof id !== 'string' || id.length === 0) return
        if (remotes != null) remotes.remove(id)
        syncSpeechOverlay()
        syncNameplateOverlay()
    }

    function clearRemotePlayers(): void {
        if (remotes != null) remotes.clear()
        syncSpeechOverlay()
        syncNameplateOverlay()
    }

    function setWorldPortals(portals: WorldPortalDef[]): void {
        portalDefs = Array.isArray(portals) ? portals.slice() : []
        const gate = architecture.gateSpot()
        let hasGate = false
        for (let i = 0; i < portalDefs.length; i++) {
            if (portalDefs[i] != null && (portalDefs[i].id === 'world-gate' || Math.hypot(portalDefs[i].x - gate.x, portalDefs[i].z - gate.z) < 1.2)) hasGate = true
        }
        if (!hasGate) portalDefs.push({ id: 'world-gate', kind: 'portal', name: 'World Gate', x: gate.x, z: gate.z, targetWorld: 'world-gate' })
        const glowing: WorldPortalDef[] = []
        for (let i = 0; i < portalDefs.length; i++) {
            const portal = portalDefs[i]
            if (portal == null) continue
            if (portal.kind === 'spawn-pad') {
                architecture.placeSpawnPad(portal.x, portal.z)
                continue
            }
            glowing.push(portal)
        }
        architecture.setPortals(glowing)
    }

    function tickPortals(dt: number): void {
        if (portalCooldown > 0) portalCooldown -= dt
        if (portalDefs.length === 0 || portalCooldown > 0) return
        for (let i = 0; i < portalDefs.length; i++) {
            const portal = portalDefs[i]
            if (Math.hypot(pos.x - portal.x, pos.z - portal.z) > 1.7) continue
            portalCooldown = 1.6
            if (portalHandler != null) portalHandler(portal)
            if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('ow-portal-enter', { detail: portal }))
            }
            break
        }
    }

    function applyTextureTo(mesh: THREE.Mesh, dataUrl: string): void {
        textureLoader.load(dataUrl, texture => {
            const mat = mesh.material as THREE.MeshStandardMaterial
            if (mat != null && 'map' in mat) {
                mat.map = texture
                mat.needsUpdate = true
            }
        })
    }

    function setWorldAssets(assets: WorldAssetAttach[]): void {
        const list = Array.isArray(assets) ? assets : []
        if (assetRoot == null) {
            assetRoot = new THREE.Group()
            assetRoot.name = 'ow-world-assets'
            scene.add(assetRoot)
        }
        while (assetRoot.children.length > 0) assetRoot.remove(assetRoot.children[0])
        for (let i = 0; i < list.length; i++) {
            const asset = list[i]
            const src = asset.dataUrl || asset.url || ''
            if (!src) continue
            if (asset.attachTo === 'sky') {
                textureLoader.load(src, texture => { scene.background = texture })
                continue
            }
            if (asset.attachTo === 'terrain') {
                const groundMesh = scene.getObjectByName('ground')
                if (groundMesh instanceof THREE.Mesh) applyTextureTo(groundMesh, src)
                continue
            }
            const board = new THREE.Mesh(
                new THREE.PlaneGeometry(asset.attachTo === 'sign' ? 1.2 : 0.9, asset.attachTo === 'sign' ? 0.8 : 0.9),
                new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide })
            )
            board.position.set(asset.attachTo === 'sign' ? -3 : 2.4, heightAt(asset.attachTo === 'sign' ? -3 : 2.4, 2) + 1.1, 2)
            applyTextureTo(board, src)
            assetRoot.add(board)
        }
    }

    const desiredCam = new THREE.Vector3()
    const camLook = new THREE.Vector3()
    const talkCam = new THREE.Vector3()
    const talkLook = new THREE.Vector3()
    let talkEnemy: Enemy | null = null
    let watchDown: Enemy | null = null
    let watchSide = 0.4
    let talkBlend = 0
    let talkFrom = 0
    let talkGoal = 0
    let talkStamp = 0
    const rayOrigin = new THREE.Vector3()
    const rayDir = new THREE.Vector3()
    const raycaster = new THREE.Raycaster()
    const occluderMeshes: THREE.InstancedMesh[] = []
    const canopies: Canopy[] = []
    const fadedKeys = new Map<string, FadeSlot>()
    const fadeGroups = new Map<string, { mesh: THREE.InstancedMesh, index: number }[]>()
    const fadeGroupOf = new Map<string, string>()
    const loader = new GLTFLoader()
    let characterTemplate: { scene: THREE.Group, animations: THREE.AnimationClip[] } | null = null
    let rockTemplate: THREE.Object3D | null = null
    const enemies: Enemy[] = []
    let relations: RelationMap = restoreRelations(spec.npcs || [], options.relations)
    let relationNow = 0
    let relationAcc = 0
    const owtest = options.owtest === true
    let escortId: string | null = null
    const projectiles: Bolt[] = []
    const pickups: Pickup[] = []
    const pickupInst = new THREE.InstancedMesh(
        new THREE.IcosahedronGeometry(0.2, 0),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.08, emissive: '#ffffff', emissiveIntensity: 0.18 }),
        24
    )
    pickupInst.count = 0
    pickupInst.frustumCulled = false
    pickupInst.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(24 * 3), 3)
    pickupInst.name = 'pickups'
    scene.add(pickupInst)
    const pickupDummy = new THREE.Object3D()
    const pickupList = Array.isArray(spec.pickups) ? spec.pickups : []
    for (let i = 0; i < pickupList.length; i++) {
        spawnPickup(pickupList[i].item, pickupList[i].x, pickupList[i].z)
    }
    const gems: Gem[] = []
    const gemMesh = new THREE.InstancedMesh(
        new THREE.OctahedronGeometry(0.22, 0),
        new THREE.MeshStandardMaterial({
            color: '#2fc6d6',
            emissive: '#2fc6d6',
            emissiveIntensity: 0.35,
            roughness: 0.3,
            metalness: 0.04,
        }),
        32
    )
    gemMesh.count = 0
    gemMesh.frustumCulled = false
    gemMesh.name = 'gems'
    // Pass 2B crystals are the visible gems. The instanced octahedra stay
    // allocated for the Pass 2A pickup bookkeeping, and stay hidden so a
    // second gem is not drawn on top of each crystal.
    gemMesh.visible = false
    scene.add(gemMesh)
    const gemProto = styleGemMesh(3)
    const gemCrystalSrc = gemProto.getObjectByName('gem-crystal')
    const gemRingSrc = gemProto.getObjectByName('gem-ring')
    const gemCrystalMesh = gemCrystalSrc != null ? gemCrystalSrc.children[0] as THREE.Mesh : null
    const gemCrystalInst = new THREE.InstancedMesh(
        gemCrystalMesh != null ? gemCrystalMesh.geometry : new THREE.OctahedronGeometry(0.24, 0),
        gemCrystalMesh != null ? gemCrystalMesh.material as THREE.Material : new THREE.MeshStandardMaterial({ color: '#5ad4de' }),
        32
    )
    gemCrystalInst.count = 0
    gemCrystalInst.frustumCulled = false
    gemCrystalInst.name = 'gem-crystals'
    scene.add(gemCrystalInst)
    const gemRingInst = new THREE.InstancedMesh(
        gemRingSrc != null ? (gemRingSrc as THREE.Mesh).geometry : new THREE.CylinderGeometry(0.4, 0.45, 0.1, 10),
        gemRingSrc != null ? (gemRingSrc as THREE.Mesh).material as THREE.Material : new THREE.MeshStandardMaterial({ color: '#8c897e' }),
        32
    )
    gemRingInst.count = 0
    gemRingInst.frustumCulled = false
    gemRingInst.name = 'gem-rings'
    scene.add(gemRingInst)
    const gemDummy = new THREE.Object3D()
    const gemList = Array.isArray(spec.gems) ? spec.gems : []
    const collectedGems = Array.isArray(options.collectedGems) ? options.collectedGems : []
    for (let i = 0; i < gemList.length; i++) {
        spawnGem(gemList[i], collectedGems.indexOf(gemList[i].id) >= 0)
    }
    const chests: Chest[] = []
    const chestList = Array.isArray(spec.chests) ? spec.chests : []
    const openedChests = Array.isArray(options.openedChests) ? options.openedChests : []
    for (let i = 0; i < chestList.length; i++) {
        const already = collectedGems.indexOf(chestList[i].id) >= 0 || openedChests.indexOf(chestList[i].id) >= 0
        spawnChest(chestList[i], already)
    }
    const landmarks: { id: string, kind: string, x: number, z: number }[] = []
    for (let i = 0; i < landmarkList.length; i++) {
        landmarks.push({ id: landmarkList[i].id, kind: landmarkList[i].kind, x: landmarkList[i].x, z: landmarkList[i].z })
    }
    spawnPass5aWorld(scene, spec, heightAt, colliders, wildFoes, foeRoots)
    const architecture: ArchitectureHandle = spawnArchitecture(scene, spec, waterMarks, heightAt, biomeKind(spec))
    const gateHome = architecture.gateSpot()
    portalDefs = [{ id: 'world-gate', kind: 'portal', name: 'World Gate', x: gateHome.x, z: gateHome.z, targetWorld: 'world-gate' }]
    let remotes: RemoteAvatarSystem | null = null
    let localSpeech: LocalSpeechHandle | null = null
    let localEmote: 'wave' | 'dance' | 'cheer' | null = null
    let localEmoteUntil = 0
    let contactShadows: ContactShadowField | null = null
    let wdlRender: WdlRenderer | null = null
    function ensureRemotes(): RemoteAvatarSystem {
        if (remotes == null) remotes = createRemoteAvatarSystem(scene, heightAt, biomeKind(spec))
        if (contactShadows != null) remotes.bindShadows(contactShadows, 80)
        return remotes
    }
    function ensureSpeech(): LocalSpeechHandle {
        if (localSpeech == null) localSpeech = createLocalSpeech(scene)
        return localSpeech
    }
    let speechLayer: HTMLDivElement | null = null
    function applyLocalLook(raw: unknown): void {
        localLook = normalizeAvatarLook(raw)
        if (weaponPivot.parent != null) weaponPivot.parent.remove(weaponPivot)
        if (playerRoot != null && playerRoot.parent != null) playerRoot.parent.remove(playerRoot)
        const next = makeTraveler({
            role: 'player',
            biome: biomeKind(spec),
            tint: spec.player.tint,
            accessory: spec.player.accessory,
            look: localLook,
        })
        localRoot.add(next.root)
        playerRoot = next.root
        localMixer = next.mixer
        localClips = next.clips
        localClips.idle.play()
        const worn = makeAccessory(spec.player.accessory, spec.player.tint)
        if (worn != null) {
            const bone = findBone(next.root, accessoryBone(spec.player.accessory))
            ;(bone == null ? next.root : bone).add(worn)
        }
        const hand = findBone(next.root, 'hand_r')
        weaponPivot.visible = weaponEquipped
        ;(hand == null ? localRoot : hand).add(weaponPivot)
    }
    function projectSpeech(x: number, y: number, z: number): { x: number, y: number } {
        const point = new THREE.Vector3(x, y, z)
        camera.updateMatrixWorld()
        const ndc = point.project(camera)
        const rect = canvas.getBoundingClientRect()
        return {
            x: (ndc.x * 0.5 + 0.5) * rect.width,
            y: (-ndc.y * 0.5 + 0.5) * rect.height,
        }
    }
    function listSpeechBubbles(): { id: string, text: string, left: number, top: number, width: number, height: number }[] {
        const rect = canvas.getBoundingClientRect()
        const viewW = Math.max(1, rect.width || canvas.clientWidth || 412)
        const viewH = Math.max(1, rect.height || canvas.clientHeight || 915)
        const out: { id: string, text: string, left: number, top: number, width: number, height: number }[] = []
        const push = (id: string, text: string, x: number, y: number, z: number): void => {
            const lines = wrapSpeechText(text, 22)
            if (lines.length === 0) return
            let longest = 8
            for (let i = 0; i < lines.length; i++) longest = Math.max(longest, lines[i].length)
            const width = Math.min(viewW - 20, Math.max(112, longest * 8.2 + 28))
            const height = 16 + lines.length * 20
            const spot = projectSpeech(x, y + 2.55, z)
            const box = clampBubbleRect({ x: spot.x, y: spot.y, width, height, viewW, viewH, margin: 10 })
            out.push({ id, text: lines.join('\n'), left: box.left, top: box.top, width: box.width, height: box.height })
        }
        if (remotes != null) {
            const bubbles = remotes.bubbles()
            for (let i = 0; i < bubbles.length; i++) push(bubbles[i].id, bubbles[i].text, bubbles[i].x, bubbles[i].y, bubbles[i].z)
        }
        if (localSpeech != null) {
            const spoken = localSpeech.current()
            if (spoken != null) push('local', spoken, pos.x, pos.y, pos.z)
        }
        return out
    }
    function syncSpeechOverlay(): void {
        const parent = canvas.parentElement
        if (parent == null) return
        if (speechLayer == null || speechLayer.parentElement !== parent) {
            speechLayer = document.createElement('div')
            speechLayer.setAttribute('data-speech-layer', '1')
            speechLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:4'
            parent.appendChild(speechLayer)
        }
        const items = listSpeechBubbles()
        while (speechLayer.children.length > items.length) speechLayer.removeChild(speechLayer.lastChild as Node)
        for (let i = 0; i < items.length; i++) {
            let node = speechLayer.children[i] as HTMLDivElement | undefined
            if (node == null) {
                node = document.createElement('div')
                node.setAttribute('data-speech-bubble', items[i].id)
                node.style.cssText = 'position:absolute;box-sizing:border-box;padding:6px 10px;border-radius:14px;background:#fff6e4;border:2px solid #d7c4a2;color:#2a241c;font:700 13px/1.25 sans-serif;white-space:pre-wrap;overflow-wrap:anywhere;text-align:center;'
                speechLayer.appendChild(node)
            }
            node.setAttribute('data-speech-bubble', items[i].id)
            node.textContent = items[i].text
            node.style.left = items[i].left + 'px'
            node.style.top = items[i].top + 'px'
            node.style.width = items[i].width + 'px'
            node.style.minHeight = items[i].height + 'px'
        }
    }
    let nameplateLayer: HTMLDivElement | null = null
    function listNameplateRects(): { id: string, name: string, left: number, top: number, width: number, height: number, color: string }[] {
        const rect = canvas.getBoundingClientRect()
        const viewW = Math.max(1, rect.width || canvas.clientWidth || 412)
        const viewH = Math.max(1, rect.height || canvas.clientHeight || 915)
        const out: { id: string, name: string, left: number, top: number, width: number, height: number, color: string }[] = []
        if (remotes == null) return out
        const plates = remotes.plates()
        for (let i = 0; i < plates.length; i++) {
            const plate = plates[i]
            const label = ellipsizeName(plate.name, viewW < 500 ? 14 : 18)
            const width = Math.min(viewW - 20, Math.max(72, label.length * 8 + 28))
            const height = 28
            const spot = projectSpeech(plate.x, plate.y + 2.15, plate.z)
            const box = clampBubbleRect({ x: spot.x, y: spot.y, width, height, viewW, viewH, margin: 10 })
            out.push({ id: plate.id, name: label, left: box.left, top: box.top, width: box.width, height: box.height, color: plate.color })
        }
        return out
    }
    function syncNameplateOverlay(): void {
        const parent = canvas.parentElement
        if (parent == null) return
        if (nameplateLayer == null || nameplateLayer.parentElement !== parent) {
            nameplateLayer = document.createElement('div')
            nameplateLayer.setAttribute('data-nameplate-layer', '1')
            nameplateLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:4'
            parent.appendChild(nameplateLayer)
        }
        const items = listNameplateRects()
        while (nameplateLayer.children.length > items.length) nameplateLayer.removeChild(nameplateLayer.lastChild as Node)
        for (let i = 0; i < items.length; i++) {
            let node = nameplateLayer.children[i] as HTMLDivElement | undefined
            if (node == null) {
                node = document.createElement('div')
                node.style.cssText = 'position:absolute;box-sizing:border-box;padding:4px 10px;border-radius:999px;background:rgba(28,24,20,0.72);border:2px solid rgba(255,236,196,0.9);color:#fff8ea;font:700 12px/1.2 sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center;'
                nameplateLayer.appendChild(node)
            }
            node.setAttribute('data-remote-nameplate', items[i].id)
            node.setAttribute('data-remote-avatar', items[i].id)
            node.setAttribute('data-avatar-color', items[i].color)
            node.textContent = items[i].name
            node.style.left = items[i].left + 'px'
            node.style.top = items[i].top + 'px'
            node.style.width = items[i].width + 'px'
            node.style.height = items[i].height + 'px'
        }
    }
    function ensureWdl(): WdlRenderer {
        if (wdlRender != null) return wdlRender
        wdlRender = createWdlRenderer({
            scene,
            heightAt,
            applyAtmosphere(atmosphere): void {
                if (atmosphere == null) return
                const fog = scene.fog as THREE.Fog
                if (typeof atmosphere.fog === 'string' && fog != null) {
                    fog.color.set(atmosphere.fog).convertSRGBToLinear()
                    scene.background = fog.color
                } else if (atmosphere.fog != null && typeof atmosphere.fog === 'object' && fog != null) {
                    if (typeof atmosphere.fog.color === 'string') fog.color.set(atmosphere.fog.color).convertSRGBToLinear()
                    if (typeof atmosphere.fog.near === 'number') fog.near = atmosphere.fog.near
                    if (typeof atmosphere.fog.far === 'number') fog.far = atmosphere.fog.far
                    scene.background = fog.color
                }
                if (typeof atmosphere.sun === 'string') sun.color.set(atmosphere.sun).convertSRGBToLinear()
                else if (atmosphere.sun != null && typeof atmosphere.sun === 'object') {
                    if (typeof atmosphere.sun.color === 'string') sun.color.set(atmosphere.sun.color).convertSRGBToLinear()
                    if (typeof atmosphere.sun.intensity === 'number') sun.intensity = atmosphere.sun.intensity
                }
                if (typeof atmosphere.sky === 'string') {
                    art.setSky({ top: atmosphere.sky, horizon: spec.sky.horizon, ground: spec.sky.ground }, 0.6, false)
                }
                if (atmosphere.mood === 'dusk' || atmosphere.timeOfDay === 'dusk' || atmosphere.timeOfDay === 'golden') {
                    sun.color.set('#ffb873').convertSRGBToLinear()
                }
            },
            applyTerrainTint(terrain): void {
                if (terrain == null) return
                const mat = ground.material as THREE.MeshStandardMaterial
                if (typeof terrain.biome === 'string' && terrain.biome.length > 0) {
                    updateTerrainArt(mat, spec, waterMarks, biomeKind(spec))
                }
                if (typeof terrain.waterLevel === 'number' && Number.isFinite(terrain.waterLevel)) {
                    for (let i = 0; i < architecture.waters.length; i++) {
                        architecture.waters[i].mesh.position.y += Math.max(-0.4, Math.min(0.4, terrain.waterLevel * 0.05))
                    }
                }
            },
            setPortals(portals): void {
                architecture.setPortals(portals)
            },
            placeSpawnPad(x, z): void {
                architecture.placeSpawnPad(x, z)
            },
        })
        return wdlRender
    }
    function applyWorldWdl(wdl: WdlV1 | unknown | null): void {
        if (assetRoot != null) {
            while (assetRoot.children.length > 0) assetRoot.remove(assetRoot.children[0])
        }
        if (wdl == null) {
            ensureWdl().apply(null)
            return
        }
        ensureWdl().apply(wdl as WdlV1)
    }
    for (let i = 0; i < architecture.waters.length; i++) art.waters.push(architecture.waters[i])
    seatPondWaters(architecture, landmarkList, spec.hills)
    spawnPondBasins(scene, landmarkList, heightAt, spec)
    spawnPathStory(scene, spec, heightAt, waterMarks)
    const dressingProps = spec.dressing != null ? spec.dressing.props : []
    if (dressingProps.length > 0) {
        for (let i = 0; i < dressingProps.length; i++) {
            colliders.push({ x: dressingProps[i].x, z: dressingProps[i].z, r: dressingProps[i].collide })
        }
        spawnDressingArchitecture(scene, dressingProps, heightAt)
    }
    const wildlife: WildlifeHandle = spawnWildlife(scene, biomeKind(spec), typeof spec.seed === 'number' ? spec.seed : 1, heightAt)
    if (mobileGpu) {
        const flies = wildlife.root.getObjectByName('wildlife-fireflies')
        if (flies != null) flies.visible = false
        const edge = scene.getObjectByName('path-edge-dress')
        if (edge != null) edge.visible = false
        const rocks = scene.getObjectByName('ridge-rocks')
        if (rocks != null) rocks.visible = false
        const blooms = scene.getObjectByName('ridge-blooms')
        if (blooms != null) blooms.visible = false
        art.moon.visible = false
    }
    ensureDust(scene)
    let vfx: VfxSystem | null = null
    function ensureVfx(): VfxSystem {
        if (vfx == null) vfx = createVfxSystem(scene, heightAt)
        return vfx
    }
    let paused = false
    let cullAtX = 1e9
    let cullAtZ = 1e9
    const battleCamPos = new THREE.Vector3()
    const battleCamLook = new THREE.Vector3()

    const foliage = spawnFoliage(scene, spec, placements, heightAt, waterMarks, colliders, biomeKind(spec))
    cullSpawnTrees(foliage)
    canvas.dataset.trees = String(foliage.canopies.length)
    for (let i = 0; i < foliage.occluders.length; i++) occluderMeshes.push(foliage.occluders[i])
    for (let i = 0; i < foliage.canopies.length; i++) canopies.push(foliage.canopies[i])
    foliage.fadeGroups.forEach((group, id) => fadeGroups.set(id, group))
    foliage.fadeGroupOf.forEach((id, key) => fadeGroupOf.set(key, id))
    for (let i = 0; i < foliage.windMats.length; i++) art.windMats.push(foliage.windMats[i])
    function ensureContactShadows(): ContactShadowField {
        if (contactShadows != null) return contactShadows
        contactShadows = createContactShadowField(96)
        scene.add(contactShadows.mesh)
        if (remotes != null) remotes.bindShadows(contactShadows, 80)
        seatStaticContactShadows()
        return contactShadows
    }

    function seatStaticContactShadows(): void {
        if (contactShadows == null) return
        let slot = 0
        for (let i = 0; i < foliage.canopies.length && slot < 48; i++) {
            const tree = foliage.canopies[i]
            if (Math.hypot(tree.x, tree.z) > 42) continue
            contactShadows.set(slot, tree.x, heightAt(tree.x, tree.z), tree.z, Math.max(0.7, tree.radius * 1.15))
            slot += 1
        }
        const buildings = Array.isArray(spec.buildings) ? spec.buildings : []
        for (let i = 0; i < buildings.length && slot < 64; i++) {
            const bld = buildings[i]
            contactShadows.set(slot, bld.x, heightAt(bld.x, bld.z), bld.z, Math.max(1.1, Math.max(bld.width, bld.depth) * 0.55))
            slot += 1
        }
        for (let i = 0; i < landmarkList.length && slot < 76; i++) {
            const mark = landmarkList[i]
            contactShadows.set(slot, mark.x, heightAt(mark.x, mark.z), mark.z, Math.max(0.8, mark.r * 0.45))
            slot += 1
        }
        contactShadows.commit()
    }

    function updateContactShadows(): void {
        if (presented < 1) return
        const field = ensureContactShadows()
        field.set(76, pos.x, pos.y, pos.z, 0.58)
        for (let i = 0; i < enemies.length && i < 3; i++) {
            field.set(77 + i, enemies[i].x, heightAt(enemies[i].x, enemies[i].z), enemies[i].z, 0.55)
        }
        field.commit()
    }

    const built = makeTraveler({ role: 'player', biome: biomeKind(spec), tint: spec.player.tint, accessory: spec.player.accessory, look: localLook })
    localRoot.add(built.root)
    playerRoot = built.root
    localMixer = built.mixer
    localClips = built.clips
    localClips.idle.play()
    const accessory = makeAccessory(spec.player.accessory, spec.player.tint)
    if (accessory != null) {
        const bone = findBone(built.root, accessoryBone(spec.player.accessory))
        ;(bone == null ? built.root : bone).add(accessory)
    }
    const hand = findBone(built.root, 'hand_r')
    weaponPivot.visible = weaponEquipped
    ;(hand == null ? localRoot : hand).add(weaponPivot)
    // The solo remote traveler is built on the first remote pose, not on the critical load path.
    if (remoteHas) remoteRoot.visible = true
    finishLoad()

    function finishLoad(): void {
        pendingLoads -= 1
        if (pendingLoads > 0 || disposed) return
        spawnEnemies()
        canvas.dataset.ready = '1'
        canvas.dataset.trees = String(canopies.length)
        onReady()
    }

    function resize(): void {
        const width = canvas.clientWidth
        const height = canvas.clientHeight
        if (width < 2 || height < 2) return
        renderer.setSize(width, height, false)
        camera.aspect = width / height
        camera.updateProjectionMatrix()
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)

    let presented = 0
    let tuneSamples = 0
    let tuneAccum = 0
    let tuned = false
    let sampleRequest: { x: number, y: number, resolve: (pixel: { r: number, g: number, b: number, luma: number }) => void } | null = null
    function frame(): void {
        raf = requestAnimationFrame(frame)
        if (document.hidden) return
        const dt = Math.min(0.05, clock.getDelta())
        const host = window as Window & { __openWorld?: { [key: string]: unknown } }
        if (host.__openWorld != null && host.__openWorld.getBuildings == null) {
            host.__openWorld.compassTargets = listCompass
            host.__openWorld.gliding = function (): boolean { return glidingNow }
            host.__openWorld.chests = listChests
            host.__openWorld.openChest = openChestById
            host.__openWorld.setCombatMode = setCombatMode
            host.__openWorld.syncCombatFoes = syncCombatFoes
            host.__openWorld.settleCombatVictory = settleCombatVictory
            host.__openWorld.triggerAidynSpellFx = triggerAidynSpellFx
            host.__openWorld.getCombatActors = getCombatActors
            host.__openWorld.hasCoverBetween = hasCoverBetween
            host.__openWorld.getBuildings = function () { return Array.isArray(spec.buildings) ? spec.buildings : [] }
            host.__openWorld.getForestZones = function () { return Array.isArray(spec.forestZones) ? spec.forestZones : [] }
            host.__openWorld.getCliffZones = function () { return Array.isArray(spec.cliffZones) ? spec.cliffZones : [] }
            host.__openWorld.getBridgeSpans = function () { return Array.isArray(spec.bridgeSpans) ? spec.bridgeSpans : [] }
            host.__openWorld.getUpdrafts = function () { return Array.isArray(spec.updrafts) ? spec.updrafts : [] }
            host.__openWorld.getWildFoes = function () { return wildFoes.map(item => Object.assign({}, item)) }
            host.__openWorld.getTerrainInfo = function () {
                let minY = 1e9
                let maxY = -1e9
                for (let x = -PLAY_RADIUS; x <= PLAY_RADIUS; x += 8) {
                    for (let z = -PLAY_RADIUS; z <= PLAY_RADIUS; z += 8) {
                        if (Math.hypot(x, z) > PLAY_RADIUS) continue
                        const y = heightAt(x, z)
                        if (y < minY) minY = y
                        if (y > maxY) maxY = y
                    }
                }
                return { playRadius: PLAY_RADIUS, minY: minY, maxY: maxY, relief: maxY - minY, slopeAt: (sx: number, sz: number) => slopeDegrees(sx, sz, spec.hills) }
            }
            host.__openWorld.setBattleFocus = function (targetId: string | null) { battleFocusId = targetId }
            host.__openWorld.applyImpulse = function (ivx: number, ivy: number, ivz: number) {
                vx += Number(ivx) || 0
                vy += Number(ivy) || 0
                vz += Number(ivz) || 0
                if ((Number(ivy) || 0) > 0.2) grounded = false
            }
            host.__openWorld.hitNearby = function (radius: number, damage: number, knockback?: number) { return hitNearbyWild(radius, damage, knockback) }
            host.__openWorld.scanPulse = function (radius: number) {
                scanLife = 0.7
                return scanNearby({ x: pos.x, z: pos.z }, radius, {
                    chests: chests.map(chest => ({ id: chest.id, x: chest.x, z: chest.z })),
                    gems: gems.filter(gem => gem.alive).map(gem => ({ id: gem.id, x: gem.x, z: gem.z })),
                    shrines: (spec.landmarks || []).filter(mark => mark.kind === 'shrine'),
                    foes: wildFoes.filter(foe => !foe.defeated),
                    quests: spec.landmarks || [],
                })
            }
            host.__openWorld.triggerAbilityFx = function (abilityId: 'gale' | 'spin' | 'aegis' | 'pulse') { spawnAbilityFx(abilityId) }
            if (typeof host.__openWorld.upsertRemotePlayer !== 'function') host.__openWorld.upsertRemotePlayer = upsertRemotePlayer
            if (typeof host.__openWorld.removeRemotePlayer !== 'function') host.__openWorld.removeRemotePlayer = removeRemotePlayer
            if (typeof host.__openWorld.clearRemotePlayers !== 'function') host.__openWorld.clearRemotePlayers = clearRemotePlayers
            host.__openWorld.setWorldPortals = setWorldPortals
            host.__openWorld.setWorldAssets = setWorldAssets
            host.__openWorld.onPortalEnter = function (handler: (portal: WorldPortalDef) => void) { portalHandler = handler }
            host.__openWorld.interactWildFoe = function (id: string, opts?: { damage?: number, stagger?: number, knockback?: number }) {
                const result = interactFoe(wildFoes, id, opts, { x: pos.x, z: pos.z })
                for (let i = 0; i < result.foes.length; i++) wildFoes[i] = result.foes[i]
                if (result.hit != null) {
                    emitCombatStart(result.hit.id, result.hit.name, foeKindOf(result.hit.id), result.hit.x, result.hit.y, result.hit.z)
                    awardFoeHit(result.hit)
                }
                return { hits: result.hit == null ? [] : [result.hit] }
            }
            if (typeof host.__openWorld.upsertRemotePlayer !== 'function') {
                host.__openWorld.upsertRemotePlayer = function (player: RemotePlayerInput) { ensureRemotes().upsert(player) }
            }
            if (typeof host.__openWorld.removeRemotePlayer !== 'function') {
                host.__openWorld.removeRemotePlayer = function (id: string) { removeRemotePlayer(id) }
            }
            if (typeof host.__openWorld.clearRemotePlayers !== 'function') {
                host.__openWorld.clearRemotePlayers = function () { clearRemotePlayers() }
            }
            if (typeof host.__openWorld.remotePlayers !== 'function') {
                host.__openWorld.remotePlayers = function () { return remotes == null ? [] : remotes.list() }
            }
            host.__openWorld.setLocalSpeech = function (text: string | null) { ensureSpeech().set(text) }
            host.__openWorld.triggerLocalEmote = function (kind: string) {
                if (kind === 'wave' || kind === 'dance' || kind === 'cheer') {
                    localEmote = kind
                    localEmoteUntil = clock.elapsedTime + 2.6
                }
            }
            host.__openWorld.applyWdl = function (wdl: WdlV1 | unknown | null) { applyWorldWdl(wdl) }
            host.__openWorld.setWorldPortals = setWorldPortals
            host.__openWorld.applyAvatarLook = function (look: unknown) { applyLocalLook(look) }
            host.__openWorld.speechBubbles = function () { return listSpeechBubbles() }
            host.__openWorld.nameplateRects = function () { return listNameplateRects() }
            host.__openWorld.remoteSceneIds = function () { return remotes == null ? [] : remotes.sceneIds() }
            host.__openWorld.worldGate = function () { return architecture.gateSpot() }
            host.__openWorld.placeAt = function (x: number, z: number) {
                if (!Number.isFinite(x) || !Number.isFinite(z)) return
                pos.x = x
                pos.z = z
                pos.y = heightAt(x, z)
            }
            host.__openWorld.avatarLook = function () { return localLook }
        }
        step(dt)
        if (vfx != null) vfx.tick(dt)
        const sampling = sampleRequest
        const hidden: THREE.Object3D[] = []
        if (sampling != null) {
            localRoot.visible = false
            remoteRoot.visible = false
            if (remotes != null) remotes.root.visible = false
            const extras: THREE.Object3D[] = [art.sun, art.moon]
            if (art.particles != null) extras.push(art.particles.points)
            for (let i = 0; i < art.groundLife.length; i++) extras.push(art.groundLife[i])
            for (let i = 0; i < art.waters.length; i++) extras.push(art.waters[i].mesh)
            for (let i = 0; i < enemies.length; i++) extras.push(enemies[i].root)
            extras.push(gemMesh)
            for (let i = 0; i < pickups.length; i++) extras.push(pickups[i].mesh)
            scene.traverse((obj) => {
                if (obj.name === 'shore-rim' || obj.name === 'dressing') extras.push(obj)
            })
            for (let i = 0; i < extras.length; i++) {
                if (!extras[i].visible) continue
                extras[i].visible = false
                hidden.push(extras[i])
            }
        }
        renderer.render(scene, camera)
        if (!tuned && mobileGpu && presented > 8 && renderer.getPixelRatio() > 0.85) {
            tuneAccum += dt
            tuneSamples += 1
            if (tuneSamples >= 18) {
                tuned = true
                if (tuneAccum / tuneSamples > 0.022) {
                    renderer.setPixelRatio(0.75)
                    resize()
                }
            }
        } else if (!tuned && presented > 30) {
            tuned = true
        }
        if (sampling != null) {
            sampleRequest = null
            localRoot.visible = true
            if (remoteHas) remoteRoot.visible = true
            if (remotes != null) remotes.root.visible = true
            for (let i = 0; i < hidden.length; i++) hidden[i].visible = true
            sampling.resolve(readCanvas(renderer, canvas, sampling.x, sampling.y))
        }
        presented += 1
    }
    raf = requestAnimationFrame(frame)

    function step(dt: number): void {
        camYaw -= input.lookX
        camPitch = clamp(camPitch + input.lookY, 0.18, 1.05)
        input.lookX = 0
        input.lookY = 0
        if (paused) {
            input.jump = false
            input.attack = false
            input.interact = false
            tickChestLids(dt)
            placeCamera(dt)
            publishStatus()
            return
        }

        const keyMag = Math.hypot(input.keyForward, input.keyStrafe)
        const joyMag = Math.hypot(input.joyX, input.joyY)
        let forward = 0
        let strafe = 0
        let running = false
        if (keyMag >= joyMag && keyMag > 0) {
            forward = input.keyForward
            strafe = input.keyStrafe
            running = input.keyRun
        } else if (joyMag > 0) {
            forward = input.joyY
            strafe = input.joyX
            running = joyMag > 0.78
        }
        const moveMag = Math.min(1, Math.hypot(forward, strafe))
        const speedBonus = 1 + Math.max(0, Math.min(12, kit.speed)) * 0.045
        const speed = (running ? RUN_SPEED : WALK_SPEED) * moveMag * speedBonus
        if (kit.maxHp !== seenMax) {
            const delta = kit.maxHp - seenMax
            seenMax = kit.maxHp
            if (delta > 0) health = Math.min(seenMax, health + delta)
            else health = Math.min(health, seenMax)
        }
        const forwardX = -Math.sin(camYaw)
        const forwardZ = -Math.cos(camYaw)
        const rightX = Math.cos(camYaw)
        const rightZ = -Math.sin(camYaw)
        const wishX = forwardX * forward + rightX * strafe
        const wishZ = forwardZ * forward + rightZ * strafe
        const wishLen = Math.hypot(wishX, wishZ)
        const moving = wishLen > 0.08 && speed > 0.15

        if (moving) {
            const dx = wishX / wishLen * speed * dt
            const dz = wishZ / wishLen * speed * dt
            tryMove(dx, dz)
            facing = dampAngle(facing, Math.atan2(wishX, wishZ), dt, 12)
        }
        if (Math.abs(vx) > 0.01 || Math.abs(vz) > 0.01) {
            tryMove(vx * dt, vz * dt)
            vx *= Math.max(0, 1 - 3.4 * dt)
            vz *= Math.max(0, 1 - 3.4 * dt)
        }
        clampCombatRing()
        tickChestLids(dt)
        tickCombatRing()

        if (input.jump) {
            jumpBuffer = 0.14
            input.jump = false
        } else {
            jumpBuffer = Math.max(0, jumpBuffer - dt)
        }
        coyote = grounded ? 0.12 : Math.max(0, coyote - dt)

        const groundY = heightAt(pos.x, pos.z)
        let justJumped = false
        if (jumpBuffer > 0 && (grounded || coyote > 0)) {
            vy = JUMP_SPEED
            grounded = false
            coyote = 0
            jumpBuffer = 0
            justJumped = true
        }
        glidingNow = false
        if (!grounded) {
            const holding = jumpHeld || input.jump
            const glide = glideStep(vy, dt, holding, vy < 0.15)
            vy = glide.vy
            glidingNow = glide.gliding
            const lift = updraftLift(pos.x, pos.y, pos.z, spec.updrafts)
            if (lift > 0.4) {
                vy += lift * dt
                glidingNow = true
            }
            vy += 0
            if (glidingNow && moving) {
                tryMove(wishX / wishLen * (GLIDE_FORWARD + 1.4) * dt, wishZ / wishLen * (GLIDE_FORWARD + 1.4) * dt)
            } else if (glidingNow) {
                tryMove(-Math.sin(facing) * GLIDE_FORWARD * 0.7 * dt, -Math.cos(facing) * GLIDE_FORWARD * 0.7 * dt)
            }
            pos.y += vy * dt
            const landY = heightAt(pos.x, pos.z)
            if (pos.y <= landY) {
                pos.y = landY
                vy = 0
                grounded = true
                glidingNow = false
            }
        } else {
            pos.y = groundY
            vy = 0
        }
        tickWildFoes(dt)
        tickAbilityFx(dt)
        tickUpdrafts(clock.elapsedTime)

        const wading = inWater(pos.x, pos.z, waterMarks, 0)
        localRoot.position.set(pos.x, pos.y - (wading && grounded ? 0.12 : 0), pos.z)
        localRoot.rotation.y = facing

        if (justJumped && localClips != null) {
            jumpPhase = 'start'
            anim = 'jump'
            fadeLocal('jumpStart')
        } else if (jumpPhase === 'start') {
            const action = localClips?.jumpStart
            if (action == null) jumpPhase = 'none'
            else if (action.time > Math.min(0.34, action.getClip().duration * 0.45)) {
                jumpPhase = 'air'
                fadeLocal('jumpLoop')
            }
        } else if (jumpPhase === 'air' && grounded) {
            jumpPhase = 'land'
            fadeLocal('jumpLand')
        } else if (jumpPhase === 'land') {
            const action = localClips?.jumpLand
            if (action == null || action.time > Math.min(0.42, action.getClip().duration * 0.55)) {
                jumpPhase = 'none'
            }
        }
        if (jumpPhase === 'none') {
            const next: AnimName = !moving ? 'idle' : running ? 'run' : 'walk'
            anim = next
            fadeLocal(next)
            if (localClips != null && moving) {
                const ref = next === 'run' ? RUN_SPEED : WALK_SPEED
                localClips[next].setEffectiveTimeScale(Math.max(0.65, speed / ref))
            }
        }
        localMixer?.update(dt)
        const posing = localEmote != null && clock.elapsedTime < localEmoteUntil
            ? localEmote
            : (jumpPhase === 'none' ? anim : 'jump')
        if (playerRoot != null) poseTraveler(playerRoot, posing, clock.elapsedTime, speed, swing)
        architecture.tick(clock.elapsedTime, reduceMotion, pos.x, pos.z)
        wildlife.tick(clock.elapsedTime, reduceMotion)
        if (remotes != null) remotes.tick(dt, clock.elapsedTime, reduceMotion)
        if (localSpeech != null) localSpeech.tick(clock.elapsedTime, pos.x, pos.y, pos.z, reduceMotion)
        syncSpeechOverlay()
        syncNameplateOverlay()
        if (wdlRender != null) wdlRender.tick(clock.elapsedTime, reduceMotion)
        updateContactShadows()
        tickDust(dt)
        if (moving && grounded && Math.sin(clock.elapsedTime * (running ? 10 : 7)) > 0.92) puffDust(pos.x, pos.y, pos.z)
        if (Math.hypot(pos.x - cullAtX, pos.z - cullAtZ) > 0.55) {
            cullCover(pos.x, pos.z)
            cullAtX = pos.x
            cullAtZ = pos.z
        }
        bobPickups(dt)
        collectGemsUnderfoot()
        stepCombat(dt)
        placeCamera(dt)
        tintDay(dt)
        const lightsNow = lightingFor(biomeKind(spec))
        const elev = (lightsNow.sunElev * Math.PI) / 180
        const lookX = -Math.sin(0.62)
        const lookZ = -Math.cos(0.62)
        const perpX = -lookZ
        const perpZ = lookX
        const reach = 26
        sun.position.set(
            pos.x + lookX * reach * 0.62 + perpX * reach * 0.48,
            pos.y + Math.tan(elev) * reach,
            pos.z + lookZ * reach * 0.62 + perpZ * reach * 0.48
        )
        sun.target.position.set(pos.x, pos.y, pos.z)
        sun.target.updateMatrixWorld()
        sunDir.copy(sun.position).sub(sun.target.position).normalize()
        art.tick({ time: clock.elapsedTime, reduceMotion, sunDir, camera })
        if (mobileGpu) art.moon.visible = false
        updateRemote(dt)
        tickPortals(dt)
    }

    function tryMove(dx: number, dz: number): void {
        if (canStand(pos.x + dx, pos.z + dz)) {
            pos.x += dx
            pos.z += dz
            return
        }
        if (canStand(pos.x + dx, pos.z)) pos.x += dx
        else if (canStand(pos.x, pos.z + dz)) pos.z += dz
    }

    function canStand(x: number, z: number): boolean {
        if (Math.hypot(x, z) > PLAY_RADIUS) return false
        const rise = heightAt(x, z) - heightAt(pos.x, pos.z)
        if (grounded && rise > 1.15) return false
        for (let i = 0; i < colliders.length; i++) {
            const c = colliders[i]
            const dx = x - c.x
            const dz = z - c.z
            const reach = c.r + PLAYER_RADIUS
            if (dx * dx + dz * dz < reach * reach) return false
        }
        return true
    }

    function fadeLocal(name: keyof ClipSet): void {
        if (localClips == null || localCurrent === name) return
        const next = localClips[name]
        const prev = localClips[localCurrent]
        next.reset().fadeIn(0.16).play()
        prev.fadeOut(0.16)
        localCurrent = name
    }

    function placeCamera(dt: number): void {
        if (watchDown != null && watchDown.dying > 0) {
            const y = heightAt(watchDown.x, watchDown.z) + 0.7
            desiredCam.set(
                watchDown.x + Math.sin(watchSide) * CAM_DIST,
                y + 2.2,
                watchDown.z + Math.cos(watchSide) * CAM_DIST
            )
            camLook.set(watchDown.x, y, watchDown.z)
            camera.position.copy(desiredCam)
            camera.lookAt(camLook.x, camLook.y, camLook.z)
            return
        }
        if (watchDown != null) watchDown = null
        const lookY = pos.y + CAM_LOOK_Y * spec.player.scale
        let dist = CAM_DIST
        const cp = Math.cos(camPitch)
        const sp = Math.sin(camPitch)
        for (let i = 0; i < 5; i++) {
            const x = pos.x + Math.sin(camYaw) * cp * dist
            const z = pos.z + Math.cos(camYaw) * cp * dist
            const y = lookY + sp * dist
            if (y > heightAt(x, z) + 0.4) break
            dist *= 0.75
        }
        const bob = reduceMotion || anim === 'idle' ? 0 : Math.sin(clock.elapsedTime * (anim === 'run' ? 10 : 7)) * 0.035
        desiredCam.set(
            pos.x + Math.sin(camYaw) * cp * dist,
            lookY + sp * dist + bob,
            pos.z + Math.cos(camYaw) * cp * dist
        )
        camLook.set(pos.x, lookY, pos.z)
        const blend = talkWeight()
        if (blend > 0.001 && talkEnemy != null && talkEnemy.alive) {
            poseTalk(talkEnemy)
            desiredCam.lerp(talkCam, blend)
            camLook.lerp(talkLook, blend)
        }
        battleBlend += ((battleFocusId != null ? 1 : 0) - battleBlend) * (1 - Math.exp(-6 * dt))
        if (battleBlend > 0.01) {
            const focus = battleFocusTarget()
            if (focus != null) {
                const pose = battleFocusPose(
                    { x: pos.x, y: pos.y, z: pos.z },
                    { x: focus.x, y: focus.y, z: focus.z },
                    facing
                )
                desiredCam.lerp(battleCamPos.set(pose.camX, pose.camY, pose.camZ), battleBlend)
                camLook.lerp(battleCamLook.set(pose.lookX, pose.lookY, pose.lookZ), battleBlend)
            }
        }
        resolveOcclusion(camLook)
        if (blend > 0.92 && talkEnemy != null && talkEnemy.alive) {
            aimTalkFrom(talkEnemy, desiredCam)
            camLook.copy(talkLook)
        }
        // The talk pose eases over 300 ms. Copy that pose directly while a
        // conversation is open, so a late frame cannot lerp onward from a
        // half-eased camera and drop the speaker down the screen.
        const talkAge = talkStamp > 0 ? performance.now() - talkStamp : 1e9
        if (snapCam || talkAge < 1000 || talkGoal > 0 || talkBlend > 0.001) {
            camera.position.copy(desiredCam)
            snapCam = false
        } else {
            camera.position.lerp(desiredCam, 1 - Math.exp(-8 * dt))
        }
        camera.lookAt(camLook.x, camLook.y, camLook.z)
        applyFadeOpacity()
    }

    function resolveOcclusion(look: THREE.Vector3): void {
        revealForQuery()
        const dx = desiredCam.x - look.x
        const dy = desiredCam.y - look.y
        const dz = desiredCam.z - look.z
        const full = Math.hypot(dx, dy, dz)
        if (full < 1e-4 || occluderMeshes.length === 0) {
            restoreFades(new Set<string>())
            publishOcclusion(look, 0)
            return
        }
        rayDir.set(dx / full, dy / full, dz / full)
        rayOrigin.copy(look).addScaledVector(rayDir, 0.42)
        raycaster.set(rayOrigin, rayDir)
        raycaster.near = 0
        raycaster.far = Math.max(0, full - 0.42)
        const hits = raycaster.intersectObjects(occluderMeshes, false)
        let solidDistance: number | null = null
        for (let i = 0; i < hits.length; i++) {
            const hit = hits[i]
            if (hit.object.userData.occluder !== 'solid') continue
            const fromLook = hit.distance + 0.42
            if (solidDistance == null || fromLook < solidDistance) solidDistance = fromLook
        }
        const pulled = pullCamera(
            { x: look.x, y: look.y, z: look.z },
            { x: desiredCam.x, y: desiredCam.y, z: desiredCam.z },
            solidDistance
        )
        desiredCam.set(pulled.x, pulled.y, pulled.z)
        const next = new Set<string>()
        for (let i = 0; i < hits.length; i++) {
            const hit = hits[i]
            const mesh = hit.object as THREE.InstancedMesh
            if (mesh.userData.fadeable !== true) continue
            if (!betweenCamera(hit.distance + 0.42, pulled.distance)) continue
            const index = typeof hit.instanceId === 'number' ? hit.instanceId : 0
            markLinked(mesh, index, next)
        }
        for (let i = 0; i < canopies.length; i++) {
            const canopy = canopies[i]
            if (!segmentHitsSphere(
                { x: look.x, y: look.y, z: look.z },
                { x: desiredCam.x, y: desiredCam.y, z: desiredCam.z },
                { x: canopy.x, y: canopy.y, z: canopy.z },
                canopy.radius
            )) continue
            markLinked(canopy.mesh, canopy.index, next)
        }
        restoreFades(next)
        concealFaded()
        publishOcclusion(look, fadedKeys.size)
    }

    function talkWeight(): number {
        const t = Math.min(1, (performance.now() - talkStamp) / 300)
        const s = t * t * (3 - 2 * t)
        talkBlend = talkFrom + (talkGoal - talkFrom) * s
        return talkBlend
    }

    function poseTalk(enemy: Enemy): void {
        enemy.root.updateMatrixWorld(true)
        const box = new THREE.Box3().setFromObject(enemy.root)
        const headY = box.isEmpty() ? enemy.root.position.y + 1.5 : box.max.y
        const feetY = box.isEmpty() ? enemy.root.position.y : box.min.y
        const fx = Math.sin(facing)
        const fz = Math.cos(facing)
        const rx = Math.cos(facing)
        const rz = -Math.sin(facing)
        const back = 7.4
        const camX = pos.x - fx * back + rx * 1.15
        const camZ = pos.z - fz * back + rz * 1.15
        const camY = Math.max(pos.y + 1.85, heightAt(camX, camZ) + 1.55)
        talkCam.set(camX, camY, camZ)
        const savedPos = camera.position.clone()
        const savedQuat = camera.quaternion.clone()
        camera.position.copy(talkCam)
        let lo = feetY - 2
        let hi = headY + 0.4
        const head = new THREE.Vector3(enemy.x, headY, enemy.z)
        for (let i = 0; i < 8; i++) {
            const mid = (lo + hi) / 2
            camera.lookAt(enemy.x, mid, enemy.z)
            camera.updateMatrixWorld(true)
            const proj = head.clone().project(camera)
            const frac = (1 - proj.y) * 0.5
            if (frac > 0.275) hi = mid
            else lo = mid
        }
        talkLook.set(enemy.x, (lo + hi) / 2, enemy.z)
        camera.position.copy(savedPos)
        camera.quaternion.copy(savedQuat)
        camera.updateMatrixWorld(true)
    }

    function aimTalkFrom(enemy: Enemy, from: THREE.Vector3): void {
        enemy.root.updateMatrixWorld(true)
        const box = new THREE.Box3().setFromObject(enemy.root)
        const headY = box.isEmpty() ? enemy.root.position.y + 1.5 : box.max.y
        const feetY = box.isEmpty() ? enemy.root.position.y : box.min.y
        const savedPos = camera.position.clone()
        const savedQuat = camera.quaternion.clone()
        camera.position.copy(from)
        let lo = feetY - 2
        let hi = headY + 0.4
        const head = new THREE.Vector3(enemy.x, headY, enemy.z)
        for (let i = 0; i < 8; i++) {
            const mid = (lo + hi) / 2
            camera.lookAt(enemy.x, mid, enemy.z)
            camera.updateMatrixWorld(true)
            const proj = head.clone().project(camera)
            const frac = (1 - proj.y) * 0.5
            if (frac > 0.275) hi = mid
            else lo = mid
        }
        talkLook.set(enemy.x, (lo + hi) / 2, enemy.z)
        camera.position.copy(savedPos)
        camera.quaternion.copy(savedQuat)
        camera.updateMatrixWorld(true)
    }

    function projectSpeaker(enemy: Enemy, y: number): { x: number, y: number } {
        const point = new THREE.Vector3(enemy.x, y, enemy.z)
        point.project(camera)
        const rect = canvas.getBoundingClientRect()
        return {
            x: rect.left + (point.x * 0.5 + 0.5) * rect.width,
            y: rect.top + (1 - (point.y * 0.5 + 0.5)) * rect.height,
        }
    }

    function applyFadeOpacity(): void {
        fadedKeys.forEach((slot) => {
            const e = slot.clone.matrix.elements
            let dist = Math.hypot(
                e[12] - camera.position.x,
                e[13] - camera.position.y,
                e[14] - camera.position.z
            )
            for (let i = 0; i < canopies.length; i++) {
                const canopy = canopies[i]
                if (canopy.mesh !== slot.mesh || canopy.index !== slot.index) continue
                const center = Math.hypot(
                    camera.position.x - canopy.x,
                    camera.position.y - canopy.y,
                    camera.position.z - canopy.z
                )
                dist = Math.min(dist, Math.max(0, center - canopy.radius))
            }
            const mat = slot.clone.material as THREE.MeshStandardMaterial
            mat.opacity = fadeOpacity(true, dist)
            const shader = mat.userData.shader as { uniforms?: { owLook?: { value: THREE.Vector3 } } } | undefined
            if (shader != null && shader.uniforms != null && shader.uniforms.owLook != null) {
                shader.uniforms.owLook.value.copy(camLook)
            }
        })
    }

    function revealForQuery(): void {
        fadedKeys.forEach((slot) => {
            slot.mesh.setMatrixAt(slot.index, slot.saved)
            slot.mesh.instanceMatrix.needsUpdate = true
        })
    }

    function concealFaded(): void {
        fadedKeys.forEach((slot) => {
            slot.mesh.setMatrixAt(slot.index, hiddenInstance)
            slot.mesh.instanceMatrix.needsUpdate = true
        })
    }

    function publishOcclusion(look: THREE.Vector3, faded: number): void {
        canvas.dataset.occluded = faded > 0 ? '1' : '0'
        canvas.dataset.camDist = String(Math.round(desiredCam.distanceTo(look) * 100) / 100)
    }

    function readFrameReport(): FrameReport {
        const distance = camera.position.distanceTo(camLook)
        const viewportHeight = window.innerHeight || canvas.clientHeight
        const occluders: OccluderFade[] = []
        fadedKeys.forEach((slot) => {
            const mat = slot.clone.material as THREE.MeshStandardMaterial
            occluders.push({
                opacity: mat.opacity,
                transparent: mat.transparent === true,
                depthWrite: mat.depthWrite === true,
            })
        })
        return {
            distance: Math.round(distance * 100) / 100,
            playerHeightRatio: Math.round(playerScreenRatio() * 1000) / 1000,
            viewportHeight: viewportHeight,
            occluders: occluders,
        }
    }

    function playerScreenRatio(): number {
        const height = window.innerHeight || canvas.clientHeight
        if (height < 1) return 0
        const box = new THREE.Box3()
        const part = new THREE.Box3()
        localRoot.updateMatrixWorld(true)
        localRoot.traverse((obj) => {
            const mesh = obj as THREE.Mesh
            if (mesh.isMesh !== true || mesh.visible === false) return
            if (mesh.name === 'slash') return
            let skip = false
            let walk: THREE.Object3D | null = obj
            while (walk != null && walk !== localRoot) {
                if (walk.name === 'outfit' || walk.name === 'weapon' || walk.name === 'accessory' || walk.name.indexOf('gear-') === 0) {
                    skip = true
                    break
                }
                walk = walk.parent
            }
            if (skip) return
            const geom = mesh.geometry
            if (geom == null) return
            if (geom.boundingBox == null) geom.computeBoundingBox()
            if (geom.boundingBox == null) return
            part.copy(geom.boundingBox).applyMatrix4(mesh.matrixWorld)
            box.union(part)
        })
        if (box.isEmpty()) return 0
        const xs = [box.min.x, box.max.x]
        const ys = [box.min.y, box.max.y]
        const zs = [box.min.z, box.max.z]
        let minScreen = Infinity
        let maxScreen = -Infinity
        const point = new THREE.Vector3()
        for (let ix = 0; ix < 2; ix++) {
            for (let iy = 0; iy < 2; iy++) {
                for (let iz = 0; iz < 2; iz++) {
                    point.set(xs[ix], ys[iy], zs[iz])
                    point.project(camera)
                    const screenY = (1 - point.y) * 0.5 * canvas.clientHeight
                    if (screenY < minScreen) minScreen = screenY
                    if (screenY > maxScreen) maxScreen = screenY
                }
            }
        }
        return (maxScreen - minScreen) / height
    }

    function markLinked(mesh: THREE.InstancedMesh, index: number, next: Set<string>): void {
        const id = fadeGroupOf.get(mesh.uuid + ':' + index)
        const group = id == null ? null : fadeGroups.get(id)
        if (group == null) {
            markFade(mesh, index, next)
            return
        }
        for (let i = 0; i < group.length; i++) markFade(group[i].mesh, group[i].index, next)
    }

    function markFade(mesh: THREE.InstancedMesh, index: number, next: Set<string>): void {
        const key = mesh.uuid + ':' + index
        next.add(key)
        showFadeClone(mesh, index)
    }

    function restoreFades(next: Set<string>): void {
        fadedKeys.forEach((slot, key) => {
            if (next.has(key)) return
            hideFadeClone(slot)
            fadedKeys.delete(key)
        })
    }

    function showFadeClone(mesh: THREE.InstancedMesh, index: number): void {
        const key = mesh.uuid + ':' + index
        if (fadedKeys.has(key)) return
        const saved = new THREE.Matrix4()
        mesh.getMatrixAt(index, saved)
        const source = mesh.material as THREE.Material
        const mat = source.clone() as THREE.MeshStandardMaterial
        mat.transparent = true
        mat.depthWrite = false
        mat.opacity = fadeOpacity(true, 4)
        mat.alphaTest = 0
        mat.customProgramCacheKey = () => 'ow-occluder-dither'
        mat.userData.owLook = camLook
        mat.onBeforeCompile = (shader) => {
            shader.uniforms.owLook = { value: camLook }
            shader.uniforms.owFadeR = { value: FADE_RAY_RADIUS }
            mat.userData.shader = shader
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nvarying vec3 vOwWorld;')
                .replace('#include <project_vertex>', '#include <project_vertex>\nvOwWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;')
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <common>', '#include <common>\nvarying vec3 vOwWorld;\nuniform vec3 owLook;\nuniform float owFadeR;')
                .replace(
                    '#include <dithering_fragment>',
                    [
                        'vec3 owRay = owLook - cameraPosition;',
                        'float owLen = max(0.001, length(owRay));',
                        'vec3 owDir = owRay / owLen;',
                        'vec3 owTo = vOwWorld - cameraPosition;',
                        'float owT = clamp(dot(owTo, owDir), 0.0, owLen);',
                        'float owRadial = length(vOwWorld - (cameraPosition + owDir * owT));',
                        'if (owRadial < owFadeR) {',
                        '  float owBx = mod(floor(gl_FragCoord.x), 4.0);',
                        '  float owBy = mod(floor(gl_FragCoord.y), 4.0);',
                        '  float owBayer = 0.0;',
                        '  if (owBy < 1.0) { owBayer = owBx < 1.0 ? 0.0 : owBx < 2.0 ? 8.0 : owBx < 3.0 ? 2.0 : 10.0; }',
                        '  else if (owBy < 2.0) { owBayer = owBx < 1.0 ? 12.0 : owBx < 2.0 ? 4.0 : owBx < 3.0 ? 14.0 : 6.0; }',
                        '  else if (owBy < 3.0) { owBayer = owBx < 1.0 ? 3.0 : owBx < 2.0 ? 11.0 : owBx < 3.0 ? 1.0 : 9.0; }',
                        '  else { owBayer = owBx < 1.0 ? 15.0 : owBx < 2.0 ? 7.0 : owBx < 3.0 ? 13.0 : 5.0; }',
                        '  if ((owBayer + 0.5) / 16.0 > opacity) discard;',
                        '}',
                        '#include <dithering_fragment>',
                    ].join('\n')
                )
        }
        mat.needsUpdate = true
        const scale = new THREE.Vector3()
        saved.decompose(new THREE.Vector3(), new THREE.Quaternion(), scale)
        if (scale.x * scale.y * scale.z < 1e-5) return
        const clone = new THREE.Mesh(mesh.geometry, mat)
        clone.name = 'occluder-fade'
        clone.matrixAutoUpdate = false
        clone.matrix.copy(saved)
        clone.frustumCulled = false
        clone.castShadow = false
        clone.receiveShadow = false
        clone.renderOrder = 2
        clone.userData.fadeClone = true
        scene.add(clone)
        clone.updateMatrixWorld(true)
        mesh.setMatrixAt(index, hiddenInstance)
        mesh.instanceMatrix.needsUpdate = true
        fadedKeys.set(key, { mesh: mesh, index: index, saved: saved, clone: clone })
    }

    function hideFadeClone(slot: FadeSlot): void {
        slot.mesh.setMatrixAt(slot.index, slot.saved)
        slot.mesh.instanceMatrix.needsUpdate = true
        scene.remove(slot.clone)
        const mat = slot.clone.material
        if (!Array.isArray(mat)) mat.dispose()
    }

    function updateRemote(dt: number): void {
        if (!remoteHas || remoteRoot.children.length === 0) return
        const k = clamp((performance.now() - remoteStart) / 140, 0, 1)
        const smooth = k * k * (3 - 2 * k)
        remoteRoot.position.set(
            remoteFrom.x + (remoteTo.x - remoteFrom.x) * smooth,
            remoteFrom.y + (remoteTo.y - remoteFrom.y) * smooth,
            remoteFrom.z + (remoteTo.z - remoteFrom.z) * smooth
        )
        remoteRoot.rotation.y = lerpAngle(remoteFrom.yaw, remoteTo.yaw, smooth)
        const next: keyof ClipSet = remoteTo.anim === 3 ? 'jumpLoop' : remoteTo.anim === 2 ? 'run' : remoteTo.anim === 1 ? 'walk' : 'idle'
        if (remoteClips != null && remoteCurrent !== next) {
            remoteClips[next].reset().fadeIn(0.16).play()
            remoteClips[remoteCurrent].fadeOut(0.16)
            remoteCurrent = next
        }
        remoteMixer?.update(dt)
    }

    function renderedRemote(): Pose {
        const k = clamp((performance.now() - remoteStart) / 140, 0, 1)
        const smooth = k * k * (3 - 2 * k)
        return {
            x: remoteFrom.x + (remoteTo.x - remoteFrom.x) * smooth,
            y: remoteFrom.y + (remoteTo.y - remoteFrom.y) * smooth,
            z: remoteFrom.z + (remoteTo.z - remoteFrom.z) * smooth,
            yaw: lerpAngle(remoteFrom.yaw, remoteTo.yaw, smooth),
            anim: remoteTo.anim,
        }
    }

    function publishStatus(): void {
        const rounded = Math.max(0, Math.round(health))
        const maxHealth = Math.max(1, Math.round(kit.maxHp || PLAYER_MAX_HEALTH))
        const field = fieldReport()
        const respawned = respawnPulse
        const placeX = Math.round(pos.x)
        const placeZ = Math.round(pos.z)
        respawnPulse = false
        if (!respawned
            && rounded === statusHealth
            && maxHealth === statusMax
            && field.hostile === statusHostile
            && field.peaceful === statusPeaceful
            && field.nearby === statusNearby
            && field.radar === statusRadar
            && placeX === statusX
            && placeZ === statusZ) return
        statusHealth = rounded
        statusMax = maxHealth
        statusHostile = field.hostile
        statusPeaceful = field.peaceful
        statusNearby = field.nearby
        statusRadar = field.radar
        statusX = placeX
        statusZ = placeZ
        if (options.onStatus != null) {
            options.onStatus({
                health: rounded,
                maxHealth,
                respawned,
                hostile: field.hostile,
                peaceful: field.peaceful,
                nearby: field.nearby,
                radar: field.radar,
                x: placeX,
                z: placeZ,
            })
        }
    }

    function stepCombat(dt: number): void {
        hurtWait = Math.max(0, hurtWait - dt)
        attackWait = Math.max(0, attackWait - dt)
        swing = Math.max(0, swing - dt / (rangedWeapon ? 0.28 : 0.38))
        const swingAngle = Math.sin((1 - swing) * Math.PI)
        const sweep = rangedWeapon ? 0.45 : 1.15
        weaponPivot.rotation.x = -swingAngle * sweep
        weaponPivot.rotation.y = swingAngle * (rangedWeapon ? 0.25 : 0.15)
        slash.visible = swing > 0.04
        slash.rotation.z = -0.4 + swingAngle * (rangedWeapon ? 0.4 : 1.7)
        const slashMat = slash.material as THREE.MeshBasicMaterial
        slashMat.opacity = 0.25 + swingAngle * 0.7
        const flashed = hurtWait > 0
        if (flashed !== playerFlashed) {
            playerFlashed = flashed
            setFlash(localRoot, flashed ? 1 : 0)
        }

        if (input.interact) {
            input.interact = false
            tryInteract()
        }
        if (combatMode) {
            input.attack = false
            swingArmed = false
        } else if (input.attack && attackWait <= 0 && health > 0) {
            input.attack = false
            attackWait = rangedWeapon ? (spec.weapon.type === 'blaster' ? 0.34 : 0.55) : (spec.weapon.type === 'staff' ? 0.62 : 0.46)
            swing = 1
            swingArmed = !rangedWeapon
            if (rangedWeapon) {
                fireBolt('player', pos.x, pos.z, facing, strikeDamage(kit.attack, 0), 8, spec.weapon.range / 8 + 0.2, '#ffcc33', 0.26)
            }
        } else if (input.attack) {
            input.attack = false
        }
        if (!combatMode && swingArmed && swing < 0.72) {
            swingArmed = false
            melee()
            hitNearbyWild(STRIKE_REACH + 0.4, strikeDamage(kit.attack, 0), 0.7)
        }

        for (let i = 0; i < enemies.length; i++) stepEnemy(enemies[i], dt, i)
        stepBolts(dt)
        relationAcc += dt
        if (relationAcc >= 1) {
            const whole = Math.floor(relationAcc)
            relationAcc -= whole
            relationNow += whole
            relations = applyEvent(relations, spec.npcs || [], { type: 'tick', seconds: whole })
        }
        publishStatus()
    }

    function melee(): void {
        const reach = STRIKE_REACH
        const bodies: { id: string, x: number, z: number, alive: boolean }[] = []
        for (let i = 0; i < enemies.length; i++) {
            const enemy = enemies[i]
            bodies.push({
                id: enemy.id,
                x: enemy.x,
                z: enemy.z,
                alive: enemy.alive && enemy.dying <= 0,
            })
        }
        const id = nearestStrike({ x: pos.x, z: pos.z }, facing, reach, bodies)
        if (id == null) return
        for (let i = 0; i < enemies.length; i++) {
            if (enemies[i].id !== id) continue
            hurtEnemy(enemies[i], strikeDamage(kit.attack, 0))
            return
        }
    }

    function fireBolt(
        team: 'player' | 'enemy',
        x: number,
        z: number,
        yaw: number,
        damage: number,
        speed: number,
        ttl: number,
        color: string,
        radius: number
    ): void {
        if (projectiles.length > 14) return
        const mesh = makeBolt(color, radius)
        scene.add(mesh)
        const ox = x + Math.sin(yaw) * 0.55
        const oz = z + Math.cos(yaw) * 0.55
        projectiles.push({
            mesh,
            x: ox,
            z: oz,
            y: heightAt(ox, oz) + 1.05,
            vx: Math.sin(yaw) * speed,
            vz: Math.cos(yaw) * speed,
            damage,
            ttl,
            team,
        })
    }

    // A peaceful person you are facing, or the one framed for talk, waits
    // instead of wandering out of a swing.
    function wantsSpace(enemy: Enemy, dist: number): boolean {
        if (enemy === talkEnemy) return false
        if (enemy.mood === 'aggro' || enemy.mood === 'provoked') return false
        const rel = relations[enemy.npcId]
        if (rel == null) return false
        return (rel.disposition === 'wary' || rel.disposition === 'hostile') && dist < 6
    }

    function heldForPlayer(enemy: Enemy, dist: number): boolean {
        if (enemy.mood === 'aggro' || enemy.mood === 'provoked') return false
        if (!(dist <= 3) || dist < 0.05) return false
        const dx = enemy.x - pos.x
        const dz = enemy.z - pos.z
        const fx = Math.sin(facing)
        const fz = Math.cos(facing)
        return (dx / dist) * fx + (dz / dist) * fz >= Math.cos(Math.PI / 6)
    }

    function stepEnemy(enemy: Enemy, dt: number, index: number): void {
        if (!enemy.alive) {
            if (enemy.dying > 0) {
                enemy.dying -= dt
                const fall = 1 - Math.max(0, enemy.dying / 2.6)
                enemy.root.visible = true
                // Lie the humanoid on its side so the tumble reads as a person,
                // not a squashed blob. Stars orbit above the head.
                // YXZ applies yaw first, then pitch, so the body tips onto its
                // side/back even when the NPC was facing sideways.
                const tip = Math.min(Math.PI / 2, (fall / 0.72) * (Math.PI / 2))
                enemy.root.rotation.order = 'YXZ'
                enemy.root.rotation.set(tip, enemy.yaw, Math.min(0.42, fall * 0.48))
                const fallenRig = findTraveler(enemy.root)
                if (fallenRig != null) poseTraveler(fallenRig, 'idle', 0, 0, 0)
                if (enemy.weapon != null) {
                    enemy.weapon.visible = true
                    enemy.weapon.rotation.set(-Math.PI / 2, 0, 0)
                }
                enemy.root.scale.set(enemy.scale, enemy.scale, enemy.scale)
                const drawn = fallenDrawOffset(enemy.x, enemy.z, pos.x, pos.z, facing)
                const drawX = drawn.drawX
                const drawZ = drawn.drawZ
                const ground = heightAt(drawX, drawZ)
                const grade = slopeGradient(drawX, drawZ, spec.hills)
                const tilt = slopeTilt(grade.dx, grade.dz)
                enemy.root.rotation.set(
                    tip + tilt.pitch * 0.42,
                    enemy.yaw,
                    Math.min(0.42, fall * 0.48) + tilt.roll * 0.42
                )
                enemy.root.position.set(drawX, ground + 0.22 + Math.sin(Math.min(1, fall) * Math.PI) * 0.08, drawZ)
                enemy.root.updateMatrixWorld(true)
                const fallenBox = new THREE.Box3().setFromObject(enemy.root)
                enemy.root.position.y += settleFallenY(fallenBox.min.y, ground)
                if (enemy.stars != null) {
                    enemy.stars.visible = true
                enemy.stars.position.set(drawX, starSeatY(ground, grade.dx, grade.dz), drawZ)
                enemy.stars.rotation.x = tilt.pitch
                enemy.stars.rotation.z = tilt.roll
                enemy.stars.rotation.y += reduceMotion ? 0 : dt * 6
                    enemy.stars.scale.setScalar(1)
                }
                enemy.bar.visible = false
                if (enemy.dying <= 0 && !combatMode) standBackUp(enemy)
                return
            }
            enemy.respawn -= dt
            enemy.root.visible = false
            enemy.bar.visible = false
            if (enemy.respawn <= 0) reviveEnemy(enemy, index)
            return
        }
        if (combatMode) {
            enemy.root.position.set(enemy.x, heightAt(enemy.x, enemy.z), enemy.z)
            enemy.root.rotation.set(0, enemy.yaw, 0)
            return
        }
        const brain = stepNpc(toNpc(enemy), dt, { x: pos.x, z: pos.z })
        applyNpc(enemy, brain.npc)
        const dx = pos.x - enemy.x
        const dz = pos.z - enemy.z
        const dist = brain.dist
        const personal = 1.9
        enemy.goalT -= dt
        enemy.attackWait -= dt
        enemy.windup = Math.max(0, enemy.windup - dt)
        let wishX = 0
        let wishZ = 0
        let wantsAttack = false
        if (enemy.mood === 'aggro' && enemy.behavior === 'ranged') {
            if (brain.wantsClose) {
                wishX = dx
                wishZ = dz
            } else if (brain.wantsKite) {
                wishX = -dx
                wishZ = -dz
            }
            if (brain.wantsRanged && enemy.attackWait <= 0) {
                const aim = Math.atan2(dx, dz)
                enemy.yaw = aim
                enemy.windup = 0.35
                fireBolt('enemy', enemy.x, enemy.z, aim, enemy.damage, 6.5, 1.8, '#ff7a1a', 0.26)
                enemy.attackWait = 1.6
            }
        } else if (enemy.mood === 'aggro') {
            if (dist > personal + 0.25) {
                wishX = dx
                wishZ = dz
            } else if (brain.wantsAttack) {
                wantsAttack = true
            }
        } else if (enemy.mood === 'provoked') {
            enemy.yaw = Math.atan2(dx, dz)
            enemy.windup = Math.max(enemy.windup, 0.16)
        } else if (wantsSpace(enemy, dist)) {
            wishX = enemy.x - pos.x
            wishZ = enemy.z - pos.z
            enemy.goalT = 1
        } else if (escortId != null && enemy.npcId === escortId) {
            const follow = 2.3
            if (dist > follow) {
                wishX = dx
                wishZ = dz
            } else {
                enemy.goalX = enemy.x
                enemy.goalZ = enemy.z
                enemy.yaw = Math.atan2(dx, dz)
            }
        } else if (enemy === talkEnemy || heldForPlayer(enemy, dist)) {
            enemy.goalX = enemy.x
            enemy.goalZ = enemy.z
            enemy.goalT = 30
            enemy.yaw = Math.atan2(dx, dz)
        } else {
            if (enemy.goalT <= 0) {
                const ang = Math.random() * Math.PI * 2
                const radius = 4 + Math.random() * 11
                enemy.goalX = Math.cos(ang) * radius
                enemy.goalZ = Math.sin(ang) * radius
                enemy.goalT = 1.6 + Math.random() * 2.2
            }
            wishX = enemy.goalX - enemy.x
            wishZ = enemy.goalZ - enemy.z
        }
        const wishLen = Math.hypot(wishX, wishZ)
        let moving = false
        if (wishLen > 0.35) {
            const stepX = wishX / wishLen * enemy.speed * dt
            const stepZ = wishZ / wishLen * enemy.speed * dt
            const nextX = enemy.x + stepX
            const nextZ = enemy.z + stepZ
            if (enemyCanStand(nextX, nextZ) && Math.hypot(nextX - pos.x, nextZ - pos.z) >= personal) {
                enemy.x = nextX
                enemy.z = nextZ
                moving = true
            } else {
                enemy.goalT = 0
            }
            enemy.yaw = Math.atan2(wishX, wishZ)
        }
        if (wantsAttack && enemy.attackWait <= 0) {
            enemy.windup = 0.42
            enemy.attackWait = 1.05
            damagePlayer(enemy.damage, enemy.x, enemy.z)
        }
        separateEnemy(enemy)
        enemy.flash = Math.max(0, enemy.flash - dt)
        const showFlash = enemy.flash > 0
        if (showFlash !== enemy.flashed) {
            enemy.flashed = showFlash
            setFlash(enemy.root, showFlash ? 1 : 0)
        }
        const y = heightAt(enemy.x, enemy.z)
        const bob = !reduceMotion && enemy.model === 'procedural' ? Math.sin(clock.elapsedTime * 3 + index) * 0.06 : 0
        const lunge = enemy.windup > 0 ? Math.sin((0.42 - enemy.windup) / 0.42 * Math.PI) * 0.12 : 0
        const dip = inWater(enemy.x, enemy.z, waterMarks, 0) ? 0.12 : 0
        enemy.root.position.set(
            enemy.x + Math.sin(enemy.yaw) * lunge,
            y + bob - dip,
            enemy.z + Math.cos(enemy.yaw) * lunge
        )
        enemy.root.rotation.order = 'XYZ'
        enemy.root.rotation.set(0, enemy.yaw, 0)
        enemy.root.visible = true
        if (enemy.idle != null && enemy.walk != null && enemy.wasMoving !== moving) {
            const next = moving ? enemy.walk : enemy.idle
            const prev = moving ? enemy.idle : enemy.walk
            next.reset().fadeIn(0.16).play()
            prev.fadeOut(0.16)
            enemy.wasMoving = moving
        }
        enemy.mixer?.update(dt)
        const npcRig = findTraveler(enemy.root)
        if (npcRig != null) poseTraveler(npcRig, moving ? 'walk' : 'idle', clock.elapsedTime + index, enemy.speed, enemy.windup)
        if (enemy.weapon != null) {
            const chop = enemy.windup > 0 ? Math.sin((0.42 - enemy.windup) / 0.42 * Math.PI) : 0
            enemy.weapon.rotation.x = -chop * 1.1
            enemy.weapon.rotation.y = chop * 0.2
        }
        const barY = y + 1.7 * enemy.scale + 0.45
        enemy.bar.position.set(enemy.x, barY, enemy.z)
        enemy.bar.quaternion.copy(camera.quaternion)
        const showing = enemy.mood === 'aggro' || enemy.mood === 'provoked'
        enemy.bar.visible = showing || enemy.health < enemy.maxHealth || enemy.flash > 0
        paintBar(enemy, enemy.health / enemy.maxHealth)
    }

    function paintBar(enemy: Enemy, ratio: number): void {
        const k = clamp(ratio, 0, 1)
        enemy.barFill.scale.x = Math.max(0.04, k)
        enemy.barFill.position.x = -(1 - k) * 0.575
        const fill = enemy.barFill.material as THREE.MeshBasicMaterial
        const angry = enemy.mood === 'aggro' || enemy.mood === 'provoked'
        fill.color.setHex(k > 0.45 ? (angry ? 0xe0a030 : 0x3ddc6a) : 0xe23d3d)
    }

    function separateEnemy(enemy: Enemy): void {
        const minBody = 1.7
        for (let i = 0; i < enemies.length; i++) {
            const other = enemies[i]
            if (other === enemy || !other.alive) continue
            const dx = enemy.x - other.x
            const dz = enemy.z - other.z
            const dist = Math.hypot(dx, dz)
            if (dist >= minBody || dist < 0.0001) continue
            const push = (minBody - dist) * 0.55
            enemy.x += (dx / dist) * push
            enemy.z += (dz / dist) * push
        }
        const dx = enemy.x - pos.x
        const dz = enemy.z - pos.z
        const dist = Math.hypot(dx, dz)
        const minPlayer = 1.9
        if (dist < minPlayer && dist > 0.0001) {
            enemy.x = pos.x + (dx / dist) * minPlayer
            enemy.z = pos.z + (dz / dist) * minPlayer
        }
    }

    function stepBolts(dt: number): void {
        for (let i = projectiles.length - 1; i >= 0; i--) {
            const bolt = projectiles[i]
            bolt.ttl -= dt
            bolt.x += bolt.vx * dt
            bolt.z += bolt.vz * dt
            bolt.y = heightAt(bolt.x, bolt.z) + 1.15
            bolt.mesh.position.set(bolt.x, bolt.y, bolt.z)
            bolt.mesh.lookAt(bolt.x + bolt.vx, bolt.y, bolt.z + bolt.vz)
            let hit = bolt.ttl <= 0 || Math.hypot(bolt.x, bolt.z) > PLAY_RADIUS + 1
            if (!hit && bolt.team === 'player') {
                for (let e = 0; e < enemies.length; e++) {
                    const enemy = enemies[e]
                    if (!enemy.alive) continue
                    const reach = 0.5 + enemy.scale * 0.2
                    if (Math.hypot(enemy.x - bolt.x, enemy.z - bolt.z) <= reach) {
                        hurtEnemy(enemy, bolt.damage)
                        hit = true
                        break
                    }
                }
            } else if (!hit) {
                if (!combatMode && Math.hypot(pos.x - bolt.x, pos.z - bolt.z) <= 0.55) {
                    damagePlayer(bolt.damage, bolt.x, bolt.z)
                    hit = true
                }
            }
            if (!hit) continue
            scene.remove(bolt.mesh)
            disposeOnce(new Set(), bolt.mesh.geometry)
            disposeOnce(new Set(), bolt.mesh.material as THREE.Material)
            projectiles.splice(i, 1)
        }
    }

    function damagePlayer(amount: number, fromX: number, fromZ: number): void {
        if (combatMode || hurtWait > 0 || health <= 0) return
        health = Math.max(0, health - strikeDamage(amount, kit.defense))
        hurtWait = 0.55
        const away = Math.atan2(pos.x - fromX, pos.z - fromZ)
        const nx = pos.x + Math.sin(away) * 0.42
        const nz = pos.z + Math.cos(away) * 0.42
        if (canStand(nx, nz)) {
            pos.x = nx
            pos.z = nz
        }
        if (health <= 0) respawnPlayer()
    }

    function respawnPlayer(): void {
        pos.set(0, heightAt(0, 0), 0)
        vy = 0
        grounded = true
        health = Math.max(1, kit.maxHp || PLAYER_MAX_HEALTH)
        seenMax = health
        hurtWait = 1.7
        respawnPulse = true
        const calmed = calmAll(enemies.map(toNpc))
        for (let i = 0; i < enemies.length; i++) applyNpc(enemies[i], calmed[i])
        for (let i = projectiles.length - 1; i >= 0; i--) {
            const bolt = projectiles[i]
            if (bolt.team === 'player') continue
            scene.remove(bolt.mesh)
            disposeOnce(new Set(), bolt.mesh.geometry)
            disposeOnce(new Set(), bolt.mesh.material as THREE.Material)
            projectiles.splice(i, 1)
        }
    }

    function hurtEnemy(enemy: Enemy, amount: number): void {
        if (!enemy.alive || enemy.dying > 0) return
        const wasHostile = enemy.mood === 'aggro' || enemy.mood === 'provoked'
        const fastIds: { [id: string]: boolean } = {}
        for (let i = 0; i < enemies.length; i++) {
            const rel = relations[enemies[i].npcId]
            if (rel != null && (rel.grudge || rel.disposition === 'hostile')) fastIds[enemies[i].id] = true
            if (enemies[i].mood === 'aggro' || enemies[i].mood === 'provoked') fastIds[enemies[i].id] = true
        }
        const report = strikeReport(enemies.map(toNpc), enemy.id, { fastIds })
        const allyNpcIds: string[] = []
        for (let i = 0; i < enemies.length; i++) {
            applyNpc(enemies[i], report.npcs[i])
            if (report.allyIds.indexOf(enemies[i].id) >= 0) allyNpcIds.push(enemies[i].npcId)
        }
        relations = applyEvent(relations, spec.npcs || [], {
            type: 'hit',
            npcId: enemy.npcId,
            allyIds: allyNpcIds,
            now: relationNow,
        })
        if (options.onEvent != null) {
            options.onEvent({ type: 'hit', npcId: enemy.npcId, allies: allyNpcIds })
        }
        if (!wasHostile && options.onEvent != null) {
            const line = allyNpcIds.length > 0
                ? enemy.name + ' and nearby friends turn hostile. You struck first.'
                : enemy.name + ' turns hostile. You struck first.'
            options.onEvent({ type: 'mood', name: enemy.name, line })
        }
        emitCombatStart(enemy.npcId || enemy.id, enemy.name, 'villager', enemy.x, heightAt(enemy.x, enemy.z), enemy.z)
        enemy.health = Math.max(0, enemy.health - amount)
        enemy.flash = 0.28
        const away = Math.atan2(enemy.x - pos.x, enemy.z - pos.z)
        const nx = enemy.x + Math.sin(away) * 0.9
        const nz = enemy.z + Math.cos(away) * 0.9
        if (Math.hypot(nx, nz) < PLAY_RADIUS - 0.5) {
            enemy.x = nx
            enemy.z = nz
        }
        if (enemy.health > 0) return
        enemy.alive = false
        enemy.health = 0
        enemy.dying = 2.6
        enemy.windup = 0
        if (enemy.stars != null) enemy.stars.visible = true
        relations = applyEvent(relations, spec.npcs || [], { type: 'down', npcId: enemy.npcId, now: relationNow })
        if (options.onEvent != null) options.onEvent({ type: 'down', npcId: enemy.npcId })
        if (!enemy.dropped && enemy.loot.length > 0) {
            enemy.dropped = true
            spawnPickup(enemy.loot, enemy.x, enemy.z)
        }
    }

    function standBackUp(enemy: Enemy): void {
        enemy.alive = true
        enemy.health = Math.max(8, Math.round(enemy.maxHealth * 0.5))
        enemy.dying = 0
        enemy.respawn = 0
        enemy.root.visible = true
        enemy.root.rotation.order = 'XYZ'
        enemy.root.rotation.set(0, enemy.yaw, 0)
        enemy.root.scale.setScalar(enemy.scale)
        enemy.bar.visible = true
        if (enemy.weapon != null) {
            enemy.weapon.visible = true
            enemy.weapon.rotation.set(0, 0, 0)
        }
        if (enemy.stars != null) enemy.stars.visible = false
        paintBar(enemy, 1)
    }

    function reviveEnemy(enemy: Enemy, index: number): void {
        const spot = enemySpot(index + enemies.length + Math.floor(Math.random() * 5))
        enemy.x = spot.x
        enemy.z = spot.z
        enemy.health = enemy.maxHealth
        enemy.alive = true
        enemy.dying = 0
        enemy.respawn = 0
        enemy.attackWait = 0.8
        enemy.windup = 0
        enemy.flash = 0
        enemy.mood = homeMood(enemy.temperament)
        enemy.provoke = 0
        enemy.leash = 0
        enemy.dropped = false
        enemy.root.rotation.x = 0
        enemy.root.visible = true
        if (enemy.weapon != null) {
            enemy.weapon.visible = true
            enemy.weapon.rotation.set(0, 0, 0)
        }
    }

    function enemyCanStand(x: number, z: number): boolean {
        if (Math.hypot(x, z) > PLAY_RADIUS - 0.4) return false
        for (let i = 0; i < colliders.length; i++) {
            const c = colliders[i]
            const dx = x - c.x
            const dz = z - c.z
            if (dx * dx + dz * dz < (c.r + 0.3) * (c.r + 0.3)) return false
        }
        return true
    }

    function colliderClearance(x: number, z: number): number {
        let nearest = 16
        for (let i = 0; i < colliders.length; i++) {
            const c = colliders[i]
            nearest = Math.min(nearest, Math.hypot(x - c.x, z - c.z) - c.r)
        }
        return nearest
    }

    function tumbleView(x: number, z: number): { ang: number, clear: boolean } {
        const y = heightAt(x, z) + 0.8
        let best = 0.6
        let bestClear = false
        for (let i = 0; i < 8; i++) {
            const ang = i / 8 * Math.PI * 2 + 0.4
            const cx = x + Math.sin(ang) * CAM_DIST
            const cz = z + Math.cos(ang) * CAM_DIST
            const dx = cx - x
            const dy = 2.2
            const dz = cz - z
            const full = Math.hypot(dx, dy, dz)
            rayDir.set(dx / full, dy / full, dz / full)
            rayOrigin.set(x, y, z)
            raycaster.set(rayOrigin, rayDir)
            raycaster.near = 0
            raycaster.far = full
            const hits = occluderMeshes.length === 0 ? [] : raycaster.intersectObjects(occluderMeshes, false)
            let blocked = false
            for (let h = 0; h < hits.length; h++) {
                if (hits[h].distance < full - 0.6) blocked = true
            }
            if (!blocked) return { ang, clear: true }
            if (!bestClear) best = ang
        }
        return { ang: best, clear: bestClear }
    }

    function spawnEnemies(): void {
        const starGeo = makeStarGeometry()
        const starMat = new THREE.MeshBasicMaterial({ color: '#ffcc33' })
        let index = 0
        for (let k = 0; k < spec.enemies.length; k++) {
            const kind = spec.enemies[k]
            for (let n = 0; n < kind.count; n++) {
                const placed = n === 0 && Number.isFinite(kind.x) && Number.isFinite(kind.z)
                const spot = placed ? { x: kind.x as number, z: kind.z as number } : enemySpot(index)
                const root = new THREE.Group()
                root.scale.setScalar(kind.scale)
                let mixer: THREE.AnimationMixer | null = null
                let idle: THREE.AnimationAction | null = null
                let walk: THREE.AnimationAction | null = null
                let enemyWeapon: THREE.Group | null = null
                if (options.art != null && options.art.enemy) {
                    root.add(makeArtSprite(options.art.enemy, 1.7, 2.15))
                } else if (kind.model === 'character' || kind.model === 'procedural') {
                    const builtNpc = makeTraveler({
                        role: 'npc',
                        name: kind.name,
                        id: typeof kind.npcId === 'string' ? kind.npcId : '',
                        biome: biomeKind(spec),
                        tint: kind.tint,
                    })
                    root.add(builtNpc.root)
                    mixer = builtNpc.mixer
                    idle = builtNpc.clips.idle
                    walk = builtNpc.clips.walk
                    idle.play()
                    const fist = findBone(builtNpc.root, 'hand_r')
                    const club = makeWeapon({ type: 'sword', damage: kind.damage, range: 2, color: kind.tint })
                    placeWeaponInHand(club)
                    ;(fist == null ? root : fist).add(club)
                    enemyWeapon = club
                } else if (kind.model === 'rock' && rockTemplate != null) {
                    const rock = rockTemplate.clone(true)
                    standOnGround(rock, 1.15)
                    root.add(rock)
                } else {
                    root.add(makeCreature(kind.tint))
                }
                scene.add(root)
                const stars = new THREE.Group()
                stars.visible = false
                const starParts: THREE.BufferGeometry[] = []
                for (let s = 0; s < 5; s++) {
                    const piece = starGeo.clone()
                    const ang = s / 5 * Math.PI * 2
                    piece.scale(0.78, 0.78, 0.78)
                    piece.translate(Math.cos(ang) * 0.28, 0.04 * (s % 2), Math.sin(ang) * 0.28)
                    starParts.push(piece)
                }
                const starMerged = BufferGeometryUtils.mergeBufferGeometries(starParts, false)
                for (let s = 0; s < starParts.length; s++) starParts[s].dispose()
                if (starMerged != null) stars.add(new THREE.Mesh(starMerged, starMat))
                scene.add(stars)
                const bar = makeHealthBar()
                scene.add(bar.group)
                const temperament = kind.temperament == null ? 'calm' : kind.temperament
                const npcId = typeof kind.npcId === 'string' && kind.npcId.length > 0 ? kind.npcId : 'n' + index
                attachNpcAccessory(root, npcAccessory(spec, npcId), kind.tint)
                const enemy: Enemy = {
                    id: 'n' + index,
                    npcId,
                    name: kind.name,
                    group: kind.group == null || kind.group.length === 0 ? kind.name : kind.group,
                    temperament,
                    mood: homeMood(temperament),
                    provoke: 0,
                    leash: 0,
                    dialogue: kind.dialogue == null || kind.dialogue.length === 0 ? ['The day is quiet.'] : kind.dialogue,
                    talkAt: 0,
                    stars,
                    loot: kind.loot == null ? '' : kind.loot,
                    dropped: false,
                    behavior: kind.behavior,
                    model: kind.model,
                    tint: kind.tint,
                    accessory: npcAccessory(spec, npcId),
                    maxHealth: kind.health,
                    health: kind.health,
                    speed: kind.speed,
                    damage: kind.damage,
                    scale: kind.scale,
                    x: spot.x,
                    z: spot.z,
                    yaw: Math.random() * Math.PI * 2,
                    alive: true,
                    respawn: 0,
                    goalX: spot.x,
                    goalZ: spot.z,
                    goalT: placed ? 40 : 0.6,
                    attackWait: 0.8,
                    windup: 0,
                    dying: 0,
                    flash: 0,
                    flashed: false,
                    weapon: enemyWeapon,
                    root,
                    mixer,
                    idle,
                    walk,
                    wasMoving: false,
                    bar: bar.group,
                    barFill: bar.fill,
                }
                root.position.set(spot.x, heightAt(spot.x, spot.z), spot.z)
                enemies.push(enemy)
                index += 1
            }
        }
    }

    function enemySpot(index: number): { x: number, z: number } {
        const marks = Array.isArray(spec.landmarks) ? spec.landmarks : []
        if (index === 0) return { x: LOOK_X * 8.6, z: LOOK_Z * 8.6 }
        if (marks.length > 0) {
            const mark = marks[index % marks.length]
            const ang = index * 2.399963 + 0.7
            return { x: mark.x + Math.cos(ang) * 2.6, z: mark.z + Math.sin(ang) * 2.6 }
        }
        const ang = index * 2.399963 + 0.7
        const radius = 18 + (index % 5) * 9
        return { x: Math.cos(ang) * radius, z: Math.sin(ang) * radius }
    }

    function toNpc(enemy: Enemy): NpcState {
        return {
            id: enemy.id,
            group: enemy.group,
            temperament: enemy.temperament,
            mood: enemy.mood,
            fight: enemy.behavior === 'ranged' ? 'ranged' : 'chase',
            x: enemy.x,
            z: enemy.z,
            provoke: enemy.provoke,
            leash: enemy.leash,
            down: !enemy.alive,
        }
    }

    function applyNpc(enemy: Enemy, npc: NpcState): void {
        enemy.mood = npc.mood
        enemy.provoke = npc.provoke
        enemy.leash = npc.leash
    }

    function itemLabel(itemId: string): string {
        const defs = spec.itemDefs || []
        for (let i = 0; i < defs.length; i++) {
            if (defs[i].id === itemId) return defs[i].name
        }
        const pieces = spec.equipables
        for (let i = 0; i < pieces.length; i++) {
            if (pieces[i].id === itemId) return pieces[i].name
        }
        const bites = spec.items
        for (let i = 0; i < bites.length; i++) {
            if (bites[i].id === itemId) return bites[i].name
        }
        return 'Item'
    }

    function slotColor(itemId: string): string {
        const pieces = spec.equipables
        for (let i = 0; i < pieces.length; i++) {
            if (pieces[i].id !== itemId) continue
            if (pieces[i].slot === 'weapon') return '#d7dde6'
            if (pieces[i].slot === 'head') return '#6ea2e0'
            if (pieces[i].slot === 'body') return '#d08a4a'
            if (pieces[i].slot === 'offhand') return '#c47ad4'
            return '#f2c14e'
        }
        return '#3ddc6a'
    }

    function listPickups(): { id: string, item: string, alive: boolean, visible: boolean, x: number, z: number }[] {
        const out: { id: string, item: string, alive: boolean, visible: boolean, x: number, z: number }[] = []
        for (let i = 0; i < pickups.length; i++) {
            out.push({
                id: 'p' + i,
                item: pickups[i].item,
                alive: pickups[i].alive,
                visible: pickups[i].alive,
                x: pickups[i].x,
                z: pickups[i].z,
            })
        }
        return out
    }

    function standBeside(x: number, z: number, dist: number): void {
        let px = x
        let pz = z + dist
        for (let i = 0; i < 8; i++) {
            const ang = Math.PI * 2 * i / 8
            const tx = x + Math.sin(ang) * dist
            const tz = z + Math.cos(ang) * dist
            const mx = (tx + x) / 2
            const mz = (tz + z) / 2
            if (canStand(tx, tz) && canStand(mx, mz)) {
                px = tx
                pz = tz
                break
            }
        }
        pos.x = px
        pos.z = pz
        pos.y = heightAt(px, pz)
        localRoot.position.set(pos.x, pos.y, pos.z)
        facing = Math.atan2(x - pos.x, z - pos.z)
        localRoot.rotation.y = facing
        camYaw = facing + Math.PI
        camPitch = 0.5
        snapCam = true
    }

    function gemRadius(value: number): number {
        if (value >= 5) return 0.3
        if (value >= 3) return 0.24
        return 0.18
    }

    function writeGemInstance(index: number, gem: { x: number, z: number, value: number, alive: boolean, phase: number }, y: number, yaw: number): void {
        const scale = gem.alive ? gemRadius(gem.value) / 0.22 : 0
        gemDummy.position.set(gem.x, y, gem.z)
        gemDummy.rotation.set(0, yaw, 0)
        gemDummy.scale.setScalar(scale)
        gemDummy.updateMatrix()
        gemMesh.setMatrixAt(index, gemDummy.matrix)
        gemMesh.count = Math.max(gemMesh.count, index + 1)
        gemMesh.instanceMatrix.needsUpdate = true
    }

    function spawnGem(gem: { id: string, x: number, z: number, value: number }, collected: boolean): void {
        const mesh = styleGemMesh(gem.value)
        mesh.castShadow = false
        mesh.visible = !collected
        mesh.position.set(gem.x, gemSeatY(heightAt(gem.x, gem.z)), gem.z)
        alignGemRing(mesh, gem.x, gem.z)
        mesh.visible = false
        const value = gem.value >= 5 ? 5 : gem.value >= 3 ? 3 : 1
        gems.push({
            id: gem.id,
            x: gem.x,
            z: gem.z,
            value,
            phase: gems.length * 0.7,
            alive: !collected,
            mesh,
        })
        writeGemInstance(gems.length - 1, gems[gems.length - 1], mesh.position.y, 0)
    }

    function spawnLandmark(mark: { id: string, kind: string, x: number, z: number, r: number }): void {
        const kind = biomeKind(spec)
        const style = landmarkStyle(mark.kind, kind)
        const y = heightAt(mark.x, mark.z)
        const radius = Math.max(1.5, mark.r)
        const lavaPool = kind === 'ember' && (style.water || mark.kind === 'ruin' || mark.kind === 'camp')
        if (style.water || lavaPool) {
            const lava = kind === 'ember'
            const waterY = mark.kind === 'pond' ? pondWaterY(mark, spec.hills) : pondRimY(mark, spec.hills) - 0.12
            const rim = makeShoreRim(radius, lava, waterY + 0.02, mark.x, mark.z)
            scene.add(rim)
            const water = makeWaterSurface(radius * 0.96, lava, waterY, mark.x, mark.z, kind)
            scene.add(water.mesh)
            art.waters.push(water)
        } else {
            const rim = new THREE.Mesh(
                new THREE.CylinderGeometry(radius * 1.06, radius * 1.1, 0.1, 24),
                padMaterial(style.rim, false)
            )
            rim.position.set(mark.x, y + 0.02, mark.z)
            scene.add(rim)
            const pad = new THREE.Mesh(
                new THREE.CylinderGeometry(radius * 0.82, radius * 0.82, 0.045, 24),
                padMaterial(style.fill, false)
            )
            pad.position.set(mark.x, y + 0.06, mark.z)
            pad.receiveShadow = true
            pad.name = 'landmark-fill'
            scene.add(pad)
            const post = new THREE.Mesh(
                new THREE.CylinderGeometry(0.08, 0.14, 0.42, 8),
                padMaterial(style.rim, false)
            )
            post.position.set(mark.x, y + 0.28, mark.z)
            post.castShadow = false
            scene.add(post)
        }
        landmarks.push({ id: mark.id, kind: mark.kind, x: mark.x, z: mark.z })
    }

    function chestLoot(id: string): string {
        let hash = 0
        for (let i = 0; i < id.length; i++) hash += id.charCodeAt(i)
        return hash % 2 === 0 ? 'healing-potion' : 'stamina-tonic'
    }

    function spawnChest(chest: { id: string, x: number, z: number, gems?: number, kind?: string }, opened: boolean): void {
        const group = new THREE.Group()
        const body = new THREE.Mesh(
            new THREE.BoxGeometry(0.72, 0.38, 0.48),
            new THREE.MeshStandardMaterial({ color: chest.kind === 'relic' ? '#8a6232' : '#7a4e28', roughness: 0.72, metalness: 0.08 })
        )
        body.position.y = 0.2
        const lidPivot = new THREE.Group()
        lidPivot.position.set(0, 0.39, -0.24)
        const lid = new THREE.Mesh(
            new THREE.BoxGeometry(0.74, 0.12, 0.5),
            new THREE.MeshStandardMaterial({ color: '#c4a15a', roughness: 0.55, metalness: 0.18 })
        )
        lid.position.set(0, 0.06, 0.24)
        lidPivot.add(lid)
        const glow = new THREE.Mesh(
            new THREE.PlaneGeometry(0.52, 0.32),
            new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: opened ? 0.85 : 0, side: THREE.DoubleSide })
        )
        glow.rotation.x = -Math.PI / 2
        glow.position.y = 0.4
        glow.visible = opened
        group.add(body)
        group.add(lidPivot)
        group.add(glow)
        const y = heightAt(chest.x, chest.z)
        group.position.set(chest.x, y, chest.z)
        group.visible = true
        if (opened) lidPivot.rotation.x = -1.15
        scene.add(group)
        const block = { x: chest.x, z: chest.z, r: opened ? 0.28 : 0.55 }
        colliders.push(block)
        chests.push({
            id: chest.id,
            x: chest.x,
            z: chest.z,
            gems: Math.max(1, Math.round(Number(chest.gems) || 5)),
            loot: chestLoot(chest.id),
            opened,
            mesh: group,
            lid: lidPivot,
            glow: glow,
            lidT: opened ? 1 : 0,
            block: block,
        })
    }

    function writePickupDraw(index: number): void {
        const pickup = pickups[index]
        if (pickup == null) return
        pickupDummy.position.copy(pickup.mesh.position)
        pickupDummy.rotation.copy(pickup.mesh.rotation)
        pickupDummy.scale.setScalar(pickup.alive ? 1 : 0)
        pickupDummy.updateMatrix()
        pickupInst.setMatrixAt(index, pickupDummy.matrix)
        const tint = new THREE.Color(slotColor(pickup.item)).convertSRGBToLinear()
        pickupInst.setColorAt(index, tint)
        pickupInst.count = Math.max(pickupInst.count, index + 1)
    }

    function spawnPickup(itemId: string, x: number, z: number): void {
        const tint = slotColor(itemId)
        const mesh = new THREE.Mesh(
            new THREE.IcosahedronGeometry(0.2, 0),
            new THREE.MeshStandardMaterial({
                color: tint,
                emissive: tint,
                emissiveIntensity: 0.22,
                roughness: 0.42,
                metalness: 0.08,
            })
        )
        mesh.castShadow = false
        mesh.position.set(x, heightAt(x, z) + (itemId === 'meadow-blade' ? 0.58 : 0.42), z)
        mesh.visible = false
        pickups.push({ item: itemId, x, z, phase: pickups.length * 0.7, alive: true, mesh })
        writePickupDraw(pickups.length - 1)
    }

    function bobPickups(dt: number): void {
        for (let i = 0; i < pickups.length; i++) {
            const pickup = pickups[i]
            if (!pickup.alive) continue
            const bob = reduceMotion ? 0 : Math.sin(clock.elapsedTime * 3 + pickup.phase) * 0.08
            const lift = pickup.item === 'meadow-blade' ? 0.58 : 0.42
            const y = heightAt(pickup.x, pickup.z) + lift + bob
            pickup.mesh.position.set(pickup.x, y, pickup.z)
            if (!reduceMotion) pickup.mesh.rotation.y += dt * 1.4
            writePickupDraw(i)
        }
        pickupInst.instanceMatrix.needsUpdate = true
        if (pickupInst.instanceColor != null) pickupInst.instanceColor.needsUpdate = true
        pickupInst.count = pickups.length
        for (let i = 0; i < gems.length; i++) {
            const gem = gems[i]
            if (!gem.alive) continue
            const bob = reduceMotion ? 0 : Math.sin(clock.elapsedTime * 3 + gem.phase) * 0.08
            const ground = heightAt(gem.x, gem.z)
            gem.mesh.position.set(gem.x, gemSeatY(ground), gem.z)
            gem.mesh.rotation.set(0, 0, 0)
            const crystal = gem.mesh.getObjectByName('gem-crystal')
            if (crystal != null) {
                crystal.position.y = bob
                crystal.rotation.z = 0.35
                if (!reduceMotion) crystal.rotation.y += dt * 1.6
            }
            alignGemRing(gem.mesh, gem.x, gem.z)
            const glint = gem.mesh.getObjectByName('gem-glint')
            if (glint != null) {
                const pulse = reduceMotion ? 0.7 : 0.45 + Math.sin(clock.elapsedTime * 5 + gem.phase) * 0.35
                glint.scale.setScalar(0.7 + pulse * 0.5)
                const mat = (glint as THREE.Mesh).material as THREE.MeshBasicMaterial
                if (mat != null) mat.opacity = 0.35 + pulse * 0.5
            }
            writeGemDraw(i, gem, bob)
        }
        gemCrystalInst.instanceMatrix.needsUpdate = true
        gemRingInst.instanceMatrix.needsUpdate = true
        gemCrystalInst.count = gems.length
        gemRingInst.count = gems.length
    }

    function writeGemDraw(index: number, gem: Gem, bob: number): void {
        const scale = gem.alive ? gemRadius(gem.value) / 0.24 : 0
        const crystal = gem.mesh.getObjectByName('gem-crystal')
        gemDummy.position.set(gem.x, gem.mesh.position.y + (crystal != null ? crystal.position.y : bob) - 0.26, gem.z)
        gemDummy.rotation.set(0, crystal != null ? crystal.rotation.y : 0, crystal != null ? crystal.rotation.z : 0.35)
        gemDummy.scale.setScalar(scale)
        gemDummy.updateMatrix()
        gemCrystalInst.setMatrixAt(index, gemDummy.matrix)
        const ring = gem.mesh.getObjectByName('gem-ring')
        gemDummy.position.set(gem.x, gem.mesh.position.y - 0.52, gem.z)
        gemDummy.rotation.set(ring != null ? ring.rotation.x : Math.PI / 2, 0, ring != null ? ring.rotation.z : 0)
        gemDummy.scale.setScalar(scale)
        gemDummy.updateMatrix()
        gemRingInst.setMatrixAt(index, gemDummy.matrix)
    }

    function nearest(): {
        gem: Gem | null
        gemDist: number
        pickup: Pickup | null
        pickupDist: number
        npc: Enemy | null
        npcDist: number
    } {
        let gem: Gem | null = null
        let gemDist = 1.75
        for (let i = 0; i < gems.length; i++) {
            const candidate = gems[i]
            if (!candidate.alive) continue
            const dist = Math.hypot(candidate.x - pos.x, candidate.z - pos.z)
            if (dist < gemDist) {
                gemDist = dist
                gem = candidate
            }
        }
        let pickup: Pickup | null = null
        let pickupDist = 1.75
        for (let i = 0; i < pickups.length; i++) {
            const candidate = pickups[i]
            if (!candidate.alive) continue
            const dist = Math.hypot(candidate.x - pos.x, candidate.z - pos.z)
            if (dist < pickupDist) {
                pickupDist = dist
                pickup = candidate
            }
        }
        let npc: Enemy | null = null
        let npcDist = 2.2
        for (let i = 0; i < enemies.length; i++) {
            const enemy = enemies[i]
            if (!enemy.alive) continue
            if (enemy.mood === 'aggro' || enemy.mood === 'provoked') continue
            const dist = Math.hypot(enemy.x - pos.x, enemy.z - pos.z)
            if (dist < npcDist) {
                npcDist = dist
                npc = enemy
            }
        }
        return { gem, gemDist, pickup, pickupDist, npc, npcDist }
    }

    const CHEST_REACH = 3.6

    function nearestChest(): { chest: Chest | null, dist: number } {
        let chest: Chest | null = null
        let dist = CHEST_REACH
        for (let i = 0; i < chests.length; i++) {
            if (chests[i].opened) continue
            const d = Math.hypot(chests[i].x - pos.x, chests[i].z - pos.z)
            if (d < dist) {
                dist = d
                chest = chests[i]
            }
        }
        return { chest, dist }
    }

    function openChest(chest: Chest): boolean {
        if (chest.opened) return false
        const accepted = options.onEvent == null
            ? true
            : options.onEvent({ type: 'gem', id: chest.id, value: chest.gems }) !== false
        chest.opened = true
        chest.mesh.visible = true
        chest.block.r = 0.28
        chest.lidT = 1
        const y = heightAt(chest.x, chest.z)
        ensureVfx().triggerChestOpenBurst(chest.x, y + 0.35, chest.z)
        if (accepted && options.onEvent != null) options.onEvent({ type: 'chest', id: chest.id, value: chest.gems, loot: chest.loot })
        return true
    }

    function listChests(): { id: string, x: number, z: number, y: number, gems: number, loot: string, opened: boolean }[] {
        const out: { id: string, x: number, z: number, y: number, gems: number, loot: string, opened: boolean }[] = []
        for (let i = 0; i < chests.length; i++) {
            out.push({
                id: chests[i].id,
                x: chests[i].x,
                z: chests[i].z,
                y: heightAt(chests[i].x, chests[i].z),
                gems: chests[i].gems,
                loot: chests[i].loot,
                opened: chests[i].opened,
            })
        }
        return out
    }

    function openChestById(id?: string): boolean {
        if (id == null || id === '') {
            const near = nearestChest()
            if (near.chest == null) return false
            return openChest(near.chest)
        }
        for (let i = 0; i < chests.length; i++) {
            if (chests[i].id !== id) continue
            const dist = Math.hypot(chests[i].x - pos.x, chests[i].z - pos.z)
            if (dist > CHEST_REACH + 0.4) return false
            return openChest(chests[i])
        }
        return false
    }

    function tickChestLids(dt: number): void {
        for (let i = 0; i < chests.length; i++) {
            const chest = chests[i]
            const goal = chest.opened ? 1 : 0
            if (chest.lidT < goal) chest.lidT = Math.min(goal, chest.lidT + dt / 0.35)
            chest.lid.rotation.x = -1.15 * chest.lidT
            const glow = chest.glow.material as THREE.MeshBasicMaterial
            glow.opacity = chest.lidT * 0.9
            chest.glow.visible = chest.lidT > 0.02
        }
    }

    function listCompass(): { id: string, kind: string, x: number, z: number, bearing: number, distance: number }[] {
        const out: { id: string, kind: string, x: number, z: number, bearing: number, distance: number }[] = []
        function push(id: string, kind: string, x: number, z: number): void {
            const dx = x - pos.x
            const dz = z - pos.z
            out.push({
                id,
                kind,
                x,
                z,
                bearing: Math.atan2(dx, dz),
                distance: Math.hypot(dx, dz),
            })
        }
        for (let i = 0; i < landmarks.length; i++) push(landmarks[i].id, 'landmark', landmarks[i].x, landmarks[i].z)
        for (let i = 0; i < chests.length; i++) {
            if (!chests[i].opened) push(chests[i].id, 'chest', chests[i].x, chests[i].z)
        }
        return out
    }

    function cullCover(px: number, pz: number): void {
        scene.traverse((obj) => {
            const mesh = obj as THREE.InstancedMesh
            if (mesh.isInstancedMesh !== true) return
            const cover = mesh.userData.fadeKind === 'cover'
            const tree = mesh.userData.fadeKind === 'tree' || mesh.userData.occluder === 'canopy' || mesh.userData.occluder === 'solid'
            if (!cover && !tree) return
            const homes = mesh.userData.homes as { x: number, z: number, matrix: THREE.Matrix4 }[] | undefined
            if (homes == null) return
            const limit = cover ? COVER_CULL_M : TREE_CULL_M
            const dummy = cullDummy
            for (let i = 0; i < homes.length; i++) {
                const far = Math.hypot(homes[i].x - px, homes[i].z - pz) > limit
                if (far) {
                    dummy.matrix.identity()
                    dummy.matrix.makeScale(0, 0, 0)
                    mesh.setMatrixAt(i, dummy.matrix)
                } else {
                    mesh.setMatrixAt(i, homes[i].matrix)
                }
            }
            mesh.instanceMatrix.needsUpdate = true
        })
    }

    function takeGem(gem: Gem): boolean {
        const accepted = options.onEvent == null
            ? true
            : options.onEvent({ type: 'gem', id: gem.id, value: gem.value }) !== false
        if (!accepted) return false
        gem.alive = false
        gem.mesh.visible = false
        const index = gems.indexOf(gem)
        if (index >= 0) writeGemInstance(index, gem, gem.mesh.position.y, gem.mesh.rotation.y)
        return true
    }

    function collectGemsUnderfoot(): void {
        for (let i = 0; i < gems.length; i++) {
            const gem = gems[i]
            if (!gem.alive) continue
            if (Math.hypot(gem.x - pos.x, gem.z - pos.z) > 0.6) continue
            takeGem(gem)
        }
    }

    // Stand in talk range, on the side farthest from everyone else, so a
    // swing at this person is not also standing on their neighbor.
    function standForTalk(npc: Enemy): void {
        let spotX = npc.x
        let spotZ = npc.z + 1.55
        let best = -1
        let found = false
        for (let ring = 0; ring < 4; ring++) {
            const reach = 1.45 + ring * 0.2
            for (let i = 0; i < 24; i++) {
                const ang = i / 24 * Math.PI * 2
                const x = npc.x + Math.sin(ang) * reach
                const z = npc.z + Math.cos(ang) * reach
                if (Math.hypot(x, z) > PLAY_RADIUS - 0.5) continue
                if (blockedForTalk(x, z)) continue
                let nearestOther = 99
                for (let n = 0; n < enemies.length; n++) {
                    const other = enemies[n]
                    if (other === npc || !other.alive) continue
                    nearestOther = Math.min(nearestOther, Math.hypot(other.x - x, other.z - z))
                }
                if (!found || nearestOther > best) {
                    spotX = x
                    spotZ = z
                    best = nearestOther
                    found = true
                }
            }
            if (found && best >= 2.6) break
        }
        if (!found) {
            const len = Math.hypot(npc.x, npc.z) || 1
            spotX = npc.x + npc.x / len * 1.55
            spotZ = npc.z + npc.z / len * 1.55
        }
        pos.x = spotX
        pos.z = spotZ
        pos.y = heightAt(pos.x, pos.z)
        localRoot.position.set(pos.x, pos.y, pos.z)
        facing = Math.atan2(npc.x - pos.x, npc.z - pos.z)
        localRoot.rotation.y = facing
        camYaw = facing + Math.PI
        camPitch = 0.42
        snapCam = true
        npc.goalX = npc.x
        npc.goalZ = npc.z
        npc.goalT = 30
    }

    function blockedForTalk(x: number, z: number): boolean {
        for (let i = 0; i < gems.length; i++) {
            if (!gems[i].alive) continue
            if (Math.hypot(gems[i].x - x, gems[i].z - z) < 1.82) return true
        }
        for (let i = 0; i < pickups.length; i++) {
            if (!pickups[i].alive) continue
            if (Math.hypot(pickups[i].x - x, pickups[i].z - z) < 1.82) return true
        }
        return false
    }

    function tryInteract(): void {
        const near = nearest()
        const box = nearestChest()
        const chestClosest = box.chest != null
            && (near.gem == null || box.dist <= near.gemDist)
            && (near.pickup == null || box.dist <= near.pickupDist)
            && (near.npc == null || box.dist <= near.npcDist)
        if (chestClosest && box.chest != null && (near.npc == null || box.dist + 0.15 < near.npcDist)) {
            openChest(box.chest)
            return
        }
        const pickupCloser = near.pickup != null && (near.gem == null || near.pickupDist <= near.gemDist)
        if (!pickupCloser && near.gem != null) {
            takeGem(near.gem)
            return
        }
        if (near.pickup != null && (near.npc == null || near.pickupDist <= near.npcDist)) {
            const accepted = options.onEvent == null
                ? true
                : options.onEvent({ type: 'pickup', id: near.pickup.item }) !== false
            if (!accepted) return
            near.pickup.alive = false
            near.pickup.mesh.visible = false
            writePickupDraw(pickups.indexOf(near.pickup))
            pickupInst.instanceMatrix.needsUpdate = true
            return
        }
        if (near.npc == null || options.onEvent == null) return
        const lines = near.npc.dialogue.length > 0 ? near.npc.dialogue : ['The day is quiet.']
        const line = lines[near.npc.talkAt % lines.length]
        near.npc.talkAt += 1
        options.onEvent({ type: 'talk', npcId: near.npc.npcId, name: near.npc.name, line })
    }

    function fieldReport(): { hostile: number, peaceful: number, nearby: string, radar: string } {
        let hostile = 0
        let peaceful = 0
        const bits: string[] = []
        for (let i = 0; i < enemies.length; i++) {
            const enemy = enemies[i]
            if (!enemy.alive) continue
            if (enemy.mood === 'aggro' || enemy.mood === 'provoked') hostile += 1
            else peaceful += 1
            const dist = Math.round(Math.hypot(enemy.x - pos.x, enemy.z - pos.z))
            bits.push(enemy.name + ':' + enemy.mood + ':' + dist)
        }
        const near = nearest()
        let nearby = ''
        const pickupCloser = near.pickup != null && (near.gem == null || near.pickupDist <= near.gemDist)
        const box = nearestChest()
        const chestClosest = box.chest != null
            && (near.gem == null || box.dist <= near.gemDist)
            && (near.pickup == null || box.dist <= near.pickupDist)
            && (near.npc == null || box.dist <= near.npcDist)
        if (chestClosest) {
            nearby = 'Open chest'
        } else if (pickupCloser && (near.npc == null || near.pickupDist <= near.npcDist)) {
            nearby = 'Take ' + itemLabel(near.pickup.item)
        } else if (near.gem != null) {
            nearby = 'Take ◆ Gem'
        } else if (near.npc != null) {
            nearby = 'Talk to ' + near.npc.name
        }
        return { hostile, peaceful, nearby, radar: bits.join(' ') }
    }

    function applyPlayerGear(
        worn: { head?: string | null, body?: string | null, weapon?: string | null, offhand?: string | null, accessory?: string | null },
        colors?: { [slot: string]: string }
    ): void {
        if (playerRoot == null) return
        const slots: Array<'head' | 'body' | 'weapon' | 'offhand' | 'accessory'> = ['head', 'body', 'weapon', 'offhand', 'accessory']
        for (let i = 0; i < slots.length; i++) {
            const slot = slots[i]
            const previous = wornGear[slot]
            if (previous != null && previous.parent != null) previous.parent.remove(previous)
            wornGear[slot] = null
            const id = worn == null ? null : worn[slot]
            if (id == null || id.length === 0) continue
            const color = colors != null && typeof colors[slot] === 'string' ? colors[slot] : '#d7dde6'
            const piece = makeGearPiece(slot, color)
            if (slot === 'weapon') {
                const hand = findBone(playerRoot, 'hand_r')
                placeWeaponInHand(piece)
                ;(hand == null ? playerRoot : hand).add(piece)
            } else if (slot === 'offhand') {
                const hand = findBone(playerRoot, 'hand_l')
                ;(hand == null ? playerRoot : hand).add(piece)
            } else if (slot === 'head') {
                const bone = findBone(playerRoot, 'Head')
                ;(bone == null ? playerRoot : bone).add(piece)
            } else if (slot === 'accessory') {
                const bone = findBone(playerRoot, 'hand_l') || findBone(playerRoot, 'spine_03')
                ;(bone == null ? playerRoot : bone).add(piece)
            } else {
                const bone = findBone(playerRoot, 'spine_03')
                ;(bone == null ? playerRoot : bone).add(piece)
            }
            wornGear[slot] = piece
        }
        if (worn != null && worn.weapon != null && worn.weapon.length > 0) {
            weaponPivot.visible = false
        } else {
            weaponPivot.visible = weaponEquipped
        }
    }

    function nearestBark(): { id: string, name: string, line: string, x: number, y: number } | null {
        let best: Enemy | null = null
        let bestDist = 7.5
        for (let i = 0; i < enemies.length; i++) {
            const enemy = enemies[i]
            if (!enemy.alive || enemy.dying > 0) continue
            if (enemy.mood !== 'peaceful' && enemy.mood !== 'neutral') continue
            const dist = Math.hypot(enemy.x - pos.x, enemy.z - pos.z)
            if (dist < 1.6 || dist >= bestDist) continue
            best = enemy
            bestDist = dist
        }
        if (best == null) return null
        const line = best.dialogue.length > 0 ? best.dialogue[0] : 'The day is quiet.'
        const spot = projectSpeaker(best, heightAt(best.x, best.z) + 2.05)
        return { id: best.npcId, name: best.name, line: line, x: spot.x, y: spot.y }
    }

    function refreshWorldLook(pixels?: Uint8Array | null): void {
        const nextPixels = pixels != null && pixels.byteLength === TEXTURE_SIZE * TEXTURE_SIZE * 4
            ? pixels
            : buildBiomePixels(spec, textureSeed(spec))
        paintGround(ground, spec, nextPixels, waterMarks)
        const lights = lightingFor(biomeKind(spec))
        const dressFogNow = spec.dressing != null ? spec.dressing.fog : null
        const fog = scene.fog as THREE.Fog
        if (fog != null) {
            fog.color.set(dressFogNow != null ? dressFogNow.color : spec.palette.fog).convertSRGBToLinear()
            fog.near = dressFogNow != null ? dressFogNow.near : lights.fogNear
            fog.far = dressFogNow != null ? dressFogNow.far : lights.fogFar
            scene.background = fog.color
        }
        hemi.color.set(lights.hemiSky).convertSRGBToLinear()
        hemi.groundColor.set(lights.hemiGround).convertSRGBToLinear()
        hemi.intensity = lights.hemiIntensity
        sun.color.set(lights.sun).convertSRGBToLinear()
        sun.intensity = lights.sunIntensity
        ambient.intensity = lights.ambient
        art.setSky(spec.sky, 0.6, false)
        art.setBiome(biomeKind(spec))
        if (playerRoot != null) {
            dressAdventurer(playerRoot, spec.player.tint === 'keep' ? '#e6b15a' : spec.player.tint)
        }
    }

    function tintDay(dt: number): void {
        dayClock += dt
        const cycle = (Math.sin(dayClock * 0.035) + 1) * 0.5
        const dawn = new THREE.Color('#f0b27a')
        const noon = new THREE.Color(spec.sky.top)
        const dusk = new THREE.Color('#c46a78')
        const skyTint = cycle < 0.5
            ? dawn.clone().lerp(noon, cycle * 2)
            : noon.clone().lerp(dusk, (cycle - 0.5) * 2)
        const lights = lightingFor(biomeKind(spec))
        hemi.color.copy(skyTint).convertSRGBToLinear()
        hemi.intensity = lights.hemiIntensity * (0.88 + cycle * 0.16)
        sun.intensity = lights.sunIntensity * (0.9 + cycle * 0.16)
        ambient.intensity = lights.ambient
        art.setSky({
            top: '#' + skyTint.getHexString(),
            horizon: spec.sky.horizon,
            ground: spec.sky.ground,
        }, cycle, cycle > 0.82)
        const fog = scene.fog as THREE.Fog
        if (fog != null) {
            const fogTint = new THREE.Color(spec.dressing != null ? spec.dressing.fog.color : spec.palette.fog)
            fog.color.copy(fogTint.lerp(skyTint, 0.18)).convertSRGBToLinear()
            scene.background = fog.color
        }
    }

    function battleFocusTarget(): { x: number, y: number, z: number } | null {
        if (battleFocusId == null) return null
        for (let i = 0; i < wildFoes.length; i++) {
            if (wildFoes[i].id === battleFocusId && !wildFoes[i].defeated) {
                return { x: wildFoes[i].x, y: wildFoes[i].y, z: wildFoes[i].z }
            }
        }
        for (let i = 0; i < enemies.length; i++) {
            if (enemies[i].npcId === battleFocusId || enemies[i].id === battleFocusId) {
                return { x: enemies[i].x, y: heightAt(enemies[i].x, enemies[i].z), z: enemies[i].z }
            }
        }
        return null
    }

    function awardFoeHit(hit: { id: string, gems?: number, defeated: boolean }): void {
        if (hit.defeated !== true) return
        foeRespawn[hit.id] = 18
        const gemsWon = Math.max(3, Math.min(8, Math.round(Number(hit.gems) || 3)))
        if (options.onEvent != null) options.onEvent({ type: 'gem', id: 'foe-' + hit.id + '-' + Math.round(clock.elapsedTime * 10), value: gemsWon })
        markWildFoeDown(hit.id)
    }

    function hitNearbyWild(radius: number, damage: number, knockback?: number): { hits: { id: string, name: string, damage: number, x: number, y: number, z: number, defeated: boolean, stagger: number }[] } {
        const villagers = enemies.map(enemy => {
            const rel = relations[enemy.npcId]
            return {
                id: enemy.npcId,
                name: enemy.name,
                x: enemy.x,
                z: enemy.z,
                y: heightAt(enemy.x, enemy.z),
                mood: enemy.mood,
                disposition: rel == null ? 'calm' : rel.disposition,
                hostile: enemy.mood === 'aggro' || enemy.mood === 'provoked' || (rel != null && rel.disposition === 'hostile'),
            }
        })
        const result = hitNearbyFoes(wildFoes, villagers, { x: pos.x, z: pos.z }, radius, damage, knockback)
        for (let i = 0; i < result.foes.length; i++) wildFoes[i] = result.foes[i]
        for (let i = 0; i < result.hits.length; i++) {
            const hit = result.hits[i]
            if (String(hit.id).indexOf('foe-') === 0) {
                emitCombatStart(hit.id, hit.name, foeKindOf(hit.id), hit.x, hit.y, hit.z)
                awardFoeHit(hit)
            }
        }
        return { hits: result.hits }
    }

    function foeKindOf(id: string): string {
        for (let i = 0; i < wildFoes.length; i++) {
            if (wildFoes[i].id === id) return wildFoes[i].kind
        }
        return 'wild-foe'
    }

    function emitCombatStart(foeId: string, foeName: string, foeKind: string, x: number, y: number, z: number): void {
        if (combatStarted[foeId] === true) return
        combatStarted[foeId] = true
        if (options.onEvent != null) options.onEvent({ type: 'combat-start', foeId: foeId, foeName: foeName, foeKind: foeKind, x: x, y: y, z: z })
    }

    function clampCombatRing(): void {
        if (!combatMode || combatRing == null) return
        const dx = pos.x - combatRing.x
        const dz = pos.z - combatRing.z
        const dist = Math.hypot(dx, dz)
        if (dist <= combatRing.radius || dist < 0.001) return
        pos.x = combatRing.x + dx / dist * combatRing.radius
        pos.z = combatRing.z + dz / dist * combatRing.radius
    }

    function setCombatMode(active: boolean, opts?: CombatModeDetail | null): void {
        combatMode = active === true
        combatClose = opts != null && opts.closeCombat === true
        combatTargetId = opts != null && opts.targetId != null ? opts.targetId : null
        combatTurn = opts != null && typeof opts.mode === 'string' ? opts.mode : (combatMode ? combatTurn : '')
        combatTargetMode = opts != null && (opts.targetMode === 'ranged' || opts.targetMode === 'magic') ? opts.targetMode : 'melee'
        if (opts != null && opts.ringCenter != null && Number.isFinite(opts.ringRadius)) {
            combatRing = { x: opts.ringCenter.x, z: opts.ringCenter.z, radius: Math.max(1.2, Number(opts.ringRadius)) }
        } else if (!combatMode) {
            combatRing = null
        }
        if (!combatMode) {
            combatRing = null
            combatTargetId = null
            combatClose = false
            combatTurn = ''
            combatTargetMode = 'melee'
        }
        if (opts != null && Array.isArray(opts.foes)) syncCombatFoes(opts.foes)
        canvas.dataset.aidynPylons = combatMode && combatRing != null ? '1' : '0'
        tickCombatRing()
    }

    function foeRootOf(id: string | null): THREE.Object3D | null {
        if (id == null) return null
        if (foeRoots[id] != null) return foeRoots[id]
        for (let i = 0; i < enemies.length; i++) {
            if (enemies[i].id === id || enemies[i].npcId === id) return enemies[i].root
        }
        return null
    }

    function tickCombatRing(): void {
        if (combatRingRoot != null) combatRingRoot.visible = false
        if (combatFlash != null) combatFlash.visible = false
        if (meleeFlashRoot != null) {
            setMeleeRangeFlash(meleeFlashRoot, false)
            meleeFlashRoot = null
        }
        if (!combatMode || combatRing == null) {
            if (vfx != null) {
                vfx.setMovementPylons({ active: false, x: 0, z: 0, radius: 1, mode: 'free', heightAt: heightAt })
                vfx.setTacticalCues({ active: false })
            }
            canvas.dataset.aidynPylons = '0'
            return
        }
        const fx = ensureVfx()
        fx.setMovementPylons({
            active: combatTurn !== 'victory' && combatTurn !== 'defeat',
            x: combatRing.x,
            z: combatRing.z,
            radius: combatRing.radius,
            mode: combatClose ? 'close' : 'free',
            heightAt: heightAt,
        })
        canvas.dataset.aidynPylons = combatTurn === 'victory' || combatTurn === 'defeat' ? '0' : '1'
        const target = combatTargetId == null ? null : combatTargetPose(combatTargetId)
        const inMelee = target != null && Math.hypot(target.x - pos.x, target.z - pos.z) <= 2.8
        fx.setTacticalCues({
            active: combatTurn === 'player-turn' || combatTurn === 'locked' || combatTurn === '',
            targetPos: target,
            targetYaw: 0,
            inMeleeRange: inMelee,
            backstabActive: false,
            highGround: target != null && pos.y - target.y >= 0.75,
            playerPos: { x: pos.x, y: pos.y, z: pos.z },
            heightAt: heightAt,
            targetMode: combatTargetMode,
        })
        const root = foeRootOf(combatTargetId)
        if (root != null) {
            setMeleeRangeFlash(root, inMelee && combatTurn !== 'victory', clock.elapsedTime)
            meleeFlashRoot = root
        }
    }

    function syncCombatFoes(foes: { id: string, x?: number, z?: number, y?: number, defeated?: boolean }[]): void {
        if (!Array.isArray(foes)) return
        for (let i = 0; i < foes.length; i++) {
            const src = foes[i]
            if (src == null || src.id == null) continue
            for (let f = 0; f < wildFoes.length; f++) {
                if (wildFoes[f].id !== src.id) continue
                if (Number.isFinite(src.x)) wildFoes[f].x = Number(src.x)
                if (Number.isFinite(src.z)) wildFoes[f].z = Number(src.z)
                wildFoes[f].y = heightAt(wildFoes[f].x, wildFoes[f].z)
                if (src.defeated === true) markWildFoeDown(wildFoes[f].id)
            }
        }
    }

    function markWildFoeDown(id: string): void {
        for (let i = 0; i < wildFoes.length; i++) {
            if (wildFoes[i].id !== id) continue
            wildFoes[i].hp = 0
            wildFoes[i].defeated = true
            wildFoes[i].state = 'defeated'
            foeRespawn[id] = Math.max(foeRespawn[id] || 0, 18)
            const root = foeRoots[id]
            if (root != null) {
                root.visible = true
                root.rotation.set(Math.PI / 2, root.rotation.y, 0.35)
                root.position.set(wildFoes[i].x, heightAt(wildFoes[i].x, wildFoes[i].z) + 0.18, wildFoes[i].z)
            }
            const fx = ensureVfx()
            fx.triggerDizzyStars(root, wildFoes[i].x, wildFoes[i].y, wildFoes[i].z, 8)
            fx.triggerDefeatPop(wildFoes[i].x, wildFoes[i].y + 0.4, wildFoes[i].z)
            return
        }
        for (let i = 0; i < enemies.length; i++) {
            if (enemies[i].id !== id && enemies[i].npcId !== id) continue
            enemies[i].alive = false
            enemies[i].health = 0
            enemies[i].dying = Math.max(enemies[i].dying, 18)
            enemies[i].windup = 0
            if (enemies[i].stars != null) enemies[i].stars.visible = true
            return
        }
    }

    function settleCombatVictory(ids: string[]): void {
        const list = Array.isArray(ids) ? ids : []
        for (let i = 0; i < list.length; i++) markWildFoeDown(list[i])
        combatTurn = 'victory'
        tickCombatRing()
    }

    function triggerAidynSpellFx(spell: string, targetId?: string | null): void {
        const fx = ensureVfx()
        const target = combatTargetPose(targetId || combatTargetId || '') || { x: pos.x, y: pos.y, z: pos.z }
        const from = { x: pos.x, y: pos.y + 1.1, z: pos.z }
        const to = { x: target.x, y: target.y + 0.9, z: target.z }
        if (spell === 'fireball') fx.triggerFireball(from, to)
        else if (spell === 'lightning') fx.triggerLightning(to)
        else if (spell === 'air-shield') fx.triggerAirShield(playerRoot, pos.x, pos.y, pos.z, 4)
        else if (spell === 'weakness') fx.triggerWeakness(to)
        else if (spell === 'haste') fx.triggerHaste(playerRoot, pos.x, pos.y, pos.z, 3)
        else if (spell === 'sense-aura') fx.triggerSenseAura(pos.x, pos.y, pos.z, wildFoes.filter(foe => !foe.defeated).map(foe => ({ x: foe.x, y: foe.y, z: foe.z, kind: 'foe' })), 36)
        else if (spell === 'heal') fx.triggerHeal(pos.x, pos.y, pos.z)
        canvas.dataset.aidynSpell = spell
    }

    function combatTargetPose(id: string): { x: number, y: number, z: number } | null {
        for (let i = 0; i < wildFoes.length; i++) {
            if (wildFoes[i].id === id) return { x: wildFoes[i].x, y: wildFoes[i].y, z: wildFoes[i].z }
        }
        for (let i = 0; i < enemies.length; i++) {
            if (enemies[i].id === id || enemies[i].npcId === id) {
                return { x: enemies[i].x, y: heightAt(enemies[i].x, enemies[i].z), z: enemies[i].z }
            }
        }
        return null
    }

    function getCombatActors(): { id: string, name: string, kind: string, team: 'player' | 'foe' | 'npc', x: number, y: number, z: number, yaw: number, hp: number, maxHp: number, hostile: boolean, defeated: boolean }[] {
        const out: { id: string, name: string, kind: string, team: 'player' | 'foe' | 'npc', x: number, y: number, z: number, yaw: number, hp: number, maxHp: number, hostile: boolean, defeated: boolean }[] = []
        out.push({
            id: 'player',
            name: 'Traveler',
            kind: 'player',
            team: 'player',
            x: pos.x,
            y: pos.y,
            z: pos.z,
            yaw: facing,
            hp: health,
            maxHp: kit.maxHp,
            hostile: false,
            defeated: health <= 0,
        })
        for (let i = 0; i < wildFoes.length; i++) {
            const foe = wildFoes[i]
            out.push({
                id: foe.id,
                name: foe.name,
                kind: foe.kind,
                team: 'foe',
                x: foe.x,
                y: foe.y,
                z: foe.z,
                yaw: 0,
                hp: foe.hp,
                maxHp: foe.maxHp,
                hostile: true,
                defeated: foe.defeated,
            })
        }
        for (let i = 0; i < enemies.length; i++) {
            const enemy = enemies[i]
            const rel = relations[enemy.npcId]
            out.push({
                id: enemy.npcId || enemy.id,
                name: enemy.name,
                kind: 'villager',
                team: 'npc',
                x: enemy.x,
                y: heightAt(enemy.x, enemy.z),
                z: enemy.z,
                yaw: enemy.yaw,
                hp: enemy.health,
                maxHp: enemy.maxHealth,
                hostile: enemy.mood === 'aggro' || enemy.mood === 'provoked' || (rel != null && rel.disposition === 'hostile'),
                defeated: !enemy.alive || enemy.dying > 0,
            })
        }
        return out
    }

    function hasCoverBetween(ax: number, az: number, bx: number, bz: number): boolean {
        const dx = bx - ax
        const dz = bz - az
        const len2 = dx * dx + dz * dz
        if (len2 < 0.0001) return false
        for (let i = 0; i < colliders.length; i++) {
            const c = colliders[i]
            if (c.r < 0.7) continue
            const t = Math.max(0, Math.min(1, ((c.x - ax) * dx + (c.z - az) * dz) / len2))
            const px = ax + dx * t
            const pz = az + dz * t
            const dist = Math.hypot(c.x - px, c.z - pz)
            if (dist < c.r && t > 0.04 && t < 0.96) return true
        }
        return false
    }

    function tickWildFoes(dt: number): void {
        for (let i = 0; i < wildFoes.length; i++) {
            const foe = wildFoes[i]
            if (foe.defeated) {
                foeRespawn[foe.id] = (foeRespawn[foe.id] == null ? 18 : foeRespawn[foe.id]) - dt
                const down = foeRoots[foe.id]
                if (down != null) {
                    down.visible = true
                    down.rotation.set(Math.PI / 2, down.rotation.y, 0.35)
                    down.position.set(foe.x, heightAt(foe.x, foe.z) + 0.18, foe.z)
                }
                if (foeRespawn[foe.id] <= 0) {
                    wildFoes[i] = respawnFoe(foe, heightAt)
                    const revived = foeRoots[foe.id]
                    if (revived != null) {
                        revived.visible = true
                        revived.rotation.set(0, 0, 0)
                    }
                }
                continue
            }
            const dist = Math.hypot(foe.x - pos.x, foe.z - pos.z)
            if (combatMode) {
                foe.y = heightAt(foe.x, foe.z)
                const held = foeRoots[foe.id]
                if (held != null) held.position.set(foe.x, foe.y, foe.z)
                continue
            }
            if (dist < foe.aggroRadius) foe.state = foe.state === 'stagger' ? 'stagger' : 'aggro'
            else foe.state = 'idle'
            const hop = foe.kind === 'moss-slime' ? Math.abs(Math.sin(clock.elapsedTime * 3.2 + i)) * 0.28 : 0
            if (foe.state === 'aggro' && dist > 1.6) {
                const speed = foe.kind === 'training-golem' ? 1.1 : foe.kind === 'ruin-construct' ? 2.2 : 1.7
                foe.x += ((pos.x - foe.x) / dist) * speed * dt
                foe.z += ((pos.z - foe.z) / dist) * speed * dt
            } else if (foe.state === 'idle') {
                foe.x += (foe.homeX - foe.x) * Math.min(1, dt * 0.6)
                foe.z += (foe.homeZ - foe.z) * Math.min(1, dt * 0.6)
            }
            foe.y = heightAt(foe.x, foe.z)
            const root = foeRoots[foe.id]
            if (root != null) {
                root.position.set(foe.x, foe.y + hop, foe.z)
                root.rotation.y += dt * (foe.kind === 'ruin-construct' ? 1.4 : 0.4)
                if (foe.state === 'aggro' && dist < 1.8 && hurtWait <= 0) {
                    damagePlayer(foe.atk, foe.x, foe.z)
                }
            }
        }
    }

    function spawnAbilityFx(abilityId: 'gale' | 'spin' | 'aegis' | 'pulse'): void {
        const color = abilityId === 'gale' ? '#b9e7ff' : abilityId === 'spin' ? '#ffe27a' : abilityId === 'aegis' ? '#9ad7c2' : '#d7c4ff'
        const geo = abilityId === 'aegis' ? new THREE.SphereGeometry(1.15, 10, 8) : new THREE.RingGeometry(0.55, abilityId === 'spin' ? 1.7 : 1.25, 18)
        const mat = new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })
        const mesh = new THREE.Mesh(geo, mat)
        mesh.rotation.x = abilityId === 'aegis' ? 0 : -Math.PI / 2
        mesh.position.set(pos.x, pos.y + 0.2, pos.z)
        scene.add(mesh)
        abilityFx.push({ mesh: mesh, life: 0.55 })
    }

    function tickAbilityFx(dt: number): void {
        for (let i = abilityFx.length - 1; i >= 0; i--) {
            const fx = abilityFx[i]
            fx.life -= dt
            fx.mesh.position.set(pos.x, pos.y + 0.25, pos.z)
            fx.mesh.scale.multiplyScalar(1 + dt * 1.8)
            const mat = fx.mesh.material as THREE.MeshBasicMaterial
            mat.opacity = Math.max(0, fx.life)
            if (fx.life <= 0) {
                scene.remove(fx.mesh)
                fx.mesh.geometry.dispose()
                mat.dispose()
                abilityFx.splice(i, 1)
            }
        }
        if (scanRing != null) {
            scanLife = Math.max(0, scanLife - dt)
            scanRing.visible = scanLife > 0
            scanRing.position.set(pos.x, heightAt(pos.x, pos.z) + 0.08, pos.z)
            scanRing.scale.setScalar(1 + (0.7 - scanLife) * 8)
        }
        tickUpdraftMeshes(clock.elapsedTime)
    }

    function tickUpdraftMeshes(time: number): void {
        const cols = Array.isArray(spec.updrafts) ? spec.updrafts : []
        for (let i = 0; i < cols.length; i++) {
            const ring = scene.getObjectByName('updraft-' + cols[i].id)
            if (ring == null) continue
            ring.rotation.y = time * 0.8
            ring.position.y = cols[i].baseY + 1.2 + Math.sin(time * 1.6 + i) * 0.25
        }
    }

    function tickUpdrafts(time: number): void {
        tickUpdraftMeshes(time)
    }

    scanRing = new THREE.Mesh(
        new THREE.RingGeometry(0.6, 0.82, 20),
        new THREE.MeshBasicMaterial({ color: '#d7f3ff', transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false })
    )
    scanRing.rotation.x = -Math.PI / 2
    scanRing.visible = false
    scene.add(scanRing)

    return {
        dispose(): void {
            if (disposed) return
            disposed = true
            cancelAnimationFrame(raf)
            observer.disconnect()
            disposeDust()
            if (vfx != null) vfx.dispose()
            window.removeEventListener('keydown', onJumpDown)
            window.removeEventListener('keyup', onJumpUp)
            window.removeEventListener('pointerdown', onJumpPointer)
            window.removeEventListener('pointerup', onJumpPointer)
            window.removeEventListener('pointercancel', onJumpPointer)
            const leftover = scene
            // Free the old meshes after the replacement world has a frame.
            // Doing it inline was stalling the first paint of the new place.
            window.setTimeout(() => disposeScene(leftover), 300)
        },
        getPose(): Pose {
            return {
                x: round2(pos.x),
                y: round2(pos.y),
                z: round2(pos.z),
                yaw: round2(facing),
                anim: ANIM_INDEX[anim],
            }
        },
        pose(): { x: number, z: number, yaw: number } {
            return { x: round2(pos.x), z: round2(pos.z), yaw: round2(facing) }
        },
        getPlayerState(): PlayerState {
            return {
                x: round2(pos.x),
                y: round2(pos.y),
                z: round2(pos.z),
                yaw: round2(facing),
                health: Math.max(0, Math.round(health)),
            }
        },
        heal(amount: number): void {
            if (health <= 0) return
            health = Math.min(kit.maxHp || PLAYER_MAX_HEALTH, health + Math.max(0, amount))
        },
        setWeaponEquipped(equipped: boolean): void {
            weaponEquipped = equipped
            weaponPivot.visible = equipped
        },
        setLoadout(worn, colors): void {
            applyPlayerGear(worn, colors)
        },
        bark(): { id: string, name: string, line: string, x: number, y: number } | null {
            return nearestBark()
        },
        humans(): number {
            let count = playerRoot != null ? 1 : 0
            for (let i = 0; i < enemies.length; i++) {
                if (enemies[i].mixer != null || findTraveler(enemies[i].root) != null) count += 1
            }
            return count
        },
        perf(): { calls: number, triangles: number, frame: number } {
            return {
                calls: renderer.info.render.calls,
                triangles: renderer.info.render.triangles,
                frame: presented,
            }
        },
        frameTree(): boolean {
            const tree = canopies.length > 0 ? canopies[0] : null
            if (tree == null) return false
            pos.x = tree.x + 2.4
            pos.z = tree.z + 0.35
            pos.y = heightAt(pos.x, pos.z)
            localRoot.position.set(pos.x, pos.y, pos.z)
            camYaw = Math.atan2(tree.x - pos.x, tree.z - pos.z)
            camPitch = 0.32
            facing = camYaw + Math.PI
            localRoot.rotation.y = facing
            snapCam = true
            return true
        },
        frameReport(): FrameReport {
            return readFrameReport()
        },
        frameGem(id?: string): boolean {
            if (typeof id === 'string' && id.charAt(0) === 'g') {
                let gem: Gem | null = null
                for (let i = 0; i < gems.length; i++) {
                    if (gems[i].id === id && gems[i].alive) {
                        gem = gems[i]
                        break
                    }
                }
                if (gem == null) return false
                standBeside(gem.x, gem.z, 1.05)
                return true
            }
            let index = -1
            if (typeof id === 'string' && id.charAt(0) === 'p') {
                const parsed = Number(id.slice(1))
                if (Number.isInteger(parsed)) index = parsed
            }
            if (index < 0 || pickups[index] == null || !pickups[index].alive) {
                index = -1
                for (let i = 0; i < pickups.length; i++) {
                    if (!pickups[i].alive) continue
                    index = i
                    break
                }
            }
            if (index < 0) return false
            const pickup = pickups[index]
            pos.x = pickup.x
            pos.z = pickup.z + 0.35
            pos.y = heightAt(pos.x, pos.z)
            localRoot.position.set(pos.x, pos.y, pos.z)
            facing = Math.atan2(pickup.x - pos.x, pickup.z - pos.z)
            localRoot.rotation.y = facing
            camYaw = facing + Math.PI
            camPitch = 0.5
            snapCam = true
            return true
        },
        pickups(): { id: string, item: string, alive: boolean, visible: boolean, x: number, z: number }[] {
            return listPickups()
        },
        livingGems(): { id: string, item: string, alive: boolean, visible: boolean }[] {
            return listPickups()
        },
        gems(): { total: number, spawns: { id: string, x: number, z: number, value: number, alive: boolean }[] } {
            const spawns: { id: string, x: number, z: number, value: number, alive: boolean }[] = []
            for (let i = 0; i < gems.length; i++) {
                spawns.push({
                    id: gems[i].id,
                    x: gems[i].x,
                    z: gems[i].z,
                    value: gems[i].value,
                    alive: gems[i].alive,
                })
            }
            return { total: spawns.length, spawns }
        },
        landmarks(): { id: string, kind: string, x: number, z: number }[] {
            return landmarks.map(mark => ({ id: mark.id, kind: mark.kind, x: mark.x, z: mark.z }))
        },
        biome(): {
            fog: { color: string, near: number, far: number, density: number }
            palette: { ground: string, foliage: string, sky: string, rock: string, fog: string }
            kits: string[]
            props: { id: string, kind: string, x: number, z: number, yaw: number, scale: number, collide: number, color: string, accent: string }[]
        } | null {
            const dressing = spec.dressing
            if (dressing == null) return null
            const props = []
            for (let i = 0; i < dressing.props.length; i++) {
                const prop = dressing.props[i]
                props.push({
                    id: prop.id,
                    kind: prop.kind,
                    x: prop.x,
                    z: prop.z,
                    yaw: prop.yaw,
                    scale: prop.scale,
                    collide: prop.collide,
                    color: prop.color,
                    accent: prop.accent,
                })
            }
            return {
                fog: {
                    color: dressing.fog.color,
                    near: dressing.fog.near,
                    far: dressing.fog.far,
                    density: dressing.fog.density,
                },
                palette: {
                    ground: dressing.palette.ground,
                    foliage: dressing.palette.foliage,
                    sky: dressing.palette.sky,
                    rock: dressing.palette.rock,
                    fog: dressing.palette.fog,
                },
                kits: dressing.kits.slice(),
                props,
            }
        },
        relations(): RelationMap {
            const out: RelationMap = {}
            const ids = Object.keys(relations)
            for (let i = 0; i < ids.length; i++) {
                const rel = relations[ids[i]]
                out[ids[i]] = {
                    affinity: rel.affinity,
                    baseline: rel.baseline,
                    disposition: rel.disposition,
                    grudge: rel.grudge,
                    notes: rel.notes.map(note => ({ kind: note.kind, text: note.text, weight: note.weight })),
                    summary: rel.summary,
                    lastHit: rel.lastHit,
                    recent: rel.recent.map(item => ({ delta: item.delta, hop: item.hop, spread: item.spread })),
                }
            }
            return out
        },
        hit(id: string): boolean {
            for (let i = 0; i < enemies.length; i++) {
                const enemy = enemies[i]
                if (enemy.npcId !== id && enemy.id !== id) continue
                if (!enemy.alive || enemy.dying > 0) return false
                hurtEnemy(enemy, strikeDamage(kit.attack, 0))
                return true
            }
            return false
        },
        advance(seconds: number): boolean {
            if (!owtest) return false
            const whole = Math.max(0, Math.round(Number(seconds) || 0))
            relationNow += whole
            relations = applyEvent(relations, spec.npcs || [], { type: 'tick', seconds: whole })
            return true
        },
        apologize(id: string): boolean {
            const before = relations[id]
            if (before == null) return false
            relations = applyEvent(relations, spec.npcs || [], { type: 'apologize', npcId: id, now: relationNow })
            return relations[id].grudge === false && before.grudge === true
        },
        nameplates(): { id: string, name: string, tag: string, x: number, y: number }[] {
            const plates: { id: string, name: string, tag: string, x: number, y: number, dist: number }[] = []
            for (let i = 0; i < enemies.length; i++) {
                const enemy = enemies[i]
                if (!enemy.alive || enemy.dying > 0) continue
                const rel = relations[enemy.npcId]
                if (rel == null) continue
                if (rel.disposition !== 'wary' && rel.disposition !== 'hostile') continue
                const spot = projectSpeaker(enemy, enemy.root.position.y + 1.8)
                plates.push({
                    id: enemy.npcId,
                    name: enemy.name,
                    tag: rel.disposition,
                    x: spot.x,
                    y: spot.y,
                    dist: Math.hypot(enemy.x - pos.x, enemy.z - pos.z),
                })
            }
            plates.sort((a, b) => a.dist - b.dist)
            return plates.slice(0, 4).map(plate => ({ id: plate.id, name: plate.name, tag: plate.tag, x: plate.x, y: plate.y }))
        },
        tumbling(): string[] {
            const ids: string[] = []
            for (let i = 0; i < enemies.length; i++) {
                if (enemies[i].dying > 0) ids.push(enemies[i].npcId)
            }
            return ids
        },
        sample(x: number, y: number): Promise<{ r: number, g: number, b: number, luma: number }> {
            return new Promise(resolve => {
                sampleRequest = { x, y, resolve }
            })
        },
        project(x: number, z: number, lift = 1.1): { x: number, y: number, inView: boolean } {
            const point = new THREE.Vector3(x, heightAt(x, z) + lift, z)
            camera.updateMatrixWorld()
            const ndc = point.project(camera)
            const rect = canvas.getBoundingClientRect()
            const inView = ndc.z >= -1 && ndc.z <= 1 && ndc.x >= -1 && ndc.x <= 1 && ndc.y >= -1 && ndc.y <= 1
            return {
                x: round2((ndc.x * 0.5 + 0.5) * rect.width + rect.left),
                y: round2((-ndc.y * 0.5 + 0.5) * rect.height + rect.top),
                inView,
            }
        },
        presented(): number {
            return presented
        },
        seed(): number {
            return mountedSeed
        },
        addPickup(item: string, x: number, z: number): void {
            if (typeof item !== 'string' || item.length === 0) return
            spawnPickup(item, x, z)
        },
        addGem(x: number, z: number, value?: number): string {
            const id = 'qg' + gems.length
            spawnGem({ id, x, z, value: value == null ? 1 : value }, false)
            return id
        },
        setEscort(npcId: string | null): void {
            escortId = typeof npcId === 'string' && npcId.length > 0 ? npcId : null
        },
        noteTalk(id: string): void {
            relations = applyEvent(relations, spec.npcs || [], { type: 'talk', npcId: id })
        },
        gift(id: string, reaction?: string): void {
            relations = applyEvent(relations, spec.npcs || [], { type: 'gift', npcId: id, reaction: reaction || 'liked' })
        },
        help(id: string, delta: number, text?: string): void {
            relations = applyEvent(relations, spec.npcs || [], { type: 'help', npcId: id, delta, text: text || 'The player helped.' })
        },
        applyLayer(patch: WorldSpec, pixels?: Uint8Array | null): void {
            if (patch == null || typeof patch !== 'object') return
            spec = patch
            bindTerrainLayout(spec)
            const cast = spec.npcs == null ? [] : spec.npcs
            for (let i = 0; i < enemies.length; i++) {
                const enemy = enemies[i]
                let npc: NonNullable<WorldSpec['npcs']>[number] | null = null
                for (let n = 0; n < cast.length; n++) {
                    if (cast[n].id === enemy.npcId) {
                        npc = cast[n]
                        break
                    }
                }
                const kind = spec.enemies.filter(item => item.npcId === enemy.npcId)[0]
                if (npc != null) {
                    enemy.name = npc.name
                    enemy.dialogue = npc.barks.length > 0 ? npc.barks.slice(0, 2) : enemy.dialogue
                    enemy.tint = npc.look.tint
                    enemy.accessory = npc.look.accessory
                    recolorRoot(enemy.root, npc.look.tint)
                    dressAdventurer(enemy.root, npc.look.tint)
                    attachNpcAccessory(enemy.root, npc.look.accessory, npc.look.tint)
                } else if (kind != null) {
                    enemy.name = kind.name
                    enemy.tint = kind.tint
                    enemy.dialogue = kind.dialogue
                    recolorRoot(enemy.root, kind.tint)
                    dressAdventurer(enemy.root, kind.tint)
                }
            }
            refreshWorldLook(pixels)
        },
        compassTargets(): { id: string, kind: string, x: number, z: number, bearing: number, distance: number }[] {
            return listCompass()
        },
        gliding(): boolean {
            return glidingNow
        },
        chests(): { id: string, x: number, z: number, y: number, gems: number, loot: string, opened: boolean }[] {
            return listChests()
        },
        openChest(id?: string): boolean {
            return openChestById(id)
        },
        frameChest(id?: string): boolean {
            let chest: Chest | null = null
            if (typeof id === 'string' && id.length > 0) {
                for (let i = 0; i < chests.length; i++) {
                    if (chests[i].id === id) chest = chests[i]
                }
            } else {
                let best = 1e9
                for (let i = 0; i < chests.length; i++) {
                    if (chests[i].opened) continue
                    const dist = Math.hypot(chests[i].x - pos.x, chests[i].z - pos.z)
                    if (dist < best) {
                        best = dist
                        chest = chests[i]
                    }
                }
            }
            if (chest == null) return false
            standBeside(chest.x, chest.z, 1.35)
            return true
        },
        setPaused(next: boolean): void {
            paused = next === true
        },
        setCombatMode(active: boolean, opts?: CombatModeDetail | null): void {
            setCombatMode(active, opts)
        },
        syncCombatFoes(foes: { id: string, x?: number, z?: number, y?: number, defeated?: boolean }[]): void {
            syncCombatFoes(foes)
        },
        settleCombatVictory(ids: string[]): void {
            settleCombatVictory(ids)
        },
        triggerAidynSpellFx(spell: string, targetId?: string | null): void {
            triggerAidynSpellFx(spell, targetId)
        },
        getCombatActors(): { id: string, name: string, kind: string, team: 'player' | 'foe' | 'npc', x: number, y: number, z: number, yaw: number, hp: number, maxHp: number, hostile: boolean, defeated: boolean }[] {
            return getCombatActors()
        },
        hasCoverBetween(ax: number, az: number, bx: number, bz: number): boolean {
            return hasCoverBetween(ax, az, bx, bz)
        },
        getBuildings() {
            return Array.isArray(spec.buildings) ? spec.buildings.map(item => Object.assign({}, item)) : []
        },
        getForestZones() {
            return Array.isArray(spec.forestZones) ? spec.forestZones.map(item => Object.assign({}, item)) : []
        },
        getCliffZones() {
            return Array.isArray(spec.cliffZones) ? spec.cliffZones.map(item => Object.assign({}, item)) : []
        },
        getBridgeSpans() {
            return Array.isArray(spec.bridgeSpans) ? spec.bridgeSpans.map(item => Object.assign({}, item)) : []
        },
        getUpdrafts() {
            return Array.isArray(spec.updrafts) ? spec.updrafts.map(item => Object.assign({}, item)) : []
        },
        getWildFoes() {
            return wildFoes.map(item => Object.assign({}, item))
        },
        getTerrainInfo() {
            let minY = 1e9
            let maxY = -1e9
            for (let x = -PLAY_RADIUS; x <= PLAY_RADIUS; x += 8) {
                for (let z = -PLAY_RADIUS; z <= PLAY_RADIUS; z += 8) {
                    if (Math.hypot(x, z) > PLAY_RADIUS) continue
                    const y = heightAt(x, z)
                    if (y < minY) minY = y
                    if (y > maxY) maxY = y
                }
            }
            return {
                playRadius: PLAY_RADIUS,
                minY: Math.round(minY * 100) / 100,
                maxY: Math.round(maxY * 100) / 100,
                relief: Math.round((maxY - minY) * 100) / 100,
                slopeAt: (x: number, z: number) => slopeDegrees(x, z, spec.hills),
            }
        },
        setBattleFocus(targetId: string | null) {
            battleFocusId = typeof targetId === 'string' && targetId.length > 0 ? targetId : null
        },
        applyImpulse(ivx: number, ivy: number, ivz: number) {
            vx += Number(ivx) || 0
            vy += Number(ivy) || 0
            vz += Number(ivz) || 0
            if ((Number(ivy) || 0) > 0.2) grounded = false
        },
        hitNearby(radius: number, damage: number, knockback?: number) {
            return hitNearbyWild(radius, damage, knockback)
        },
        scanPulse(radius: number) {
            scanLife = 0.7
            if (scanRing != null) scanRing.visible = true
            const shrines = (spec.landmarks || []).filter(mark => mark.kind === 'shrine').map(mark => ({ id: mark.id, x: mark.x, z: mark.z }))
            return scanNearby({ x: pos.x, z: pos.z }, radius, {
                chests: chests.map(chest => ({ id: chest.id, x: chest.x, z: chest.z })),
                gems: gems.filter(gem => gem.alive).map(gem => ({ id: gem.id, x: gem.x, z: gem.z })),
                shrines: shrines,
                foes: wildFoes.filter(foe => !foe.defeated).map(foe => ({ id: foe.id, x: foe.x, z: foe.z })),
                quests: (spec.landmarks || []).map(mark => ({ id: mark.id, x: mark.x, z: mark.z })),
            })
        },
        triggerAbilityFx(abilityId: 'gale' | 'spin' | 'aegis' | 'pulse') {
            spawnAbilityFx(abilityId)
        },
        interactWildFoe(id: string, opts?: { damage?: number, stagger?: number, knockback?: number }) {
            const result = interactFoe(wildFoes, id, opts, { x: pos.x, z: pos.z })
            for (let i = 0; i < result.foes.length; i++) wildFoes[i] = result.foes[i]
            if (result.hit != null) {
                emitCombatStart(result.hit.id, result.hit.name, foeKindOf(result.hit.id), result.hit.x, result.hit.y, result.hit.z)
                awardFoeHit(result.hit)
            }
            return { hits: result.hit == null ? [] : [result.hit] }
        },
        fallenPose(): { id: string, headY: number, feetY: number, span: number, lying: boolean }[] {
            const out: { id: string, headY: number, feetY: number, span: number, lying: boolean }[] = []
            for (let i = 0; i < enemies.length; i++) {
                const enemy = enemies[i]
                if (enemy.dying <= 0) continue
                enemy.root.updateMatrixWorld(true)
                const box = new THREE.Box3().setFromObject(enemy.root)
                const head = findBone(enemy.root, 'Head')
                const headPos = new THREE.Vector3()
                if (head != null) head.getWorldPosition(headPos)
                else headPos.set(enemy.x, box.max.y, enemy.z)
                const feetY = box.min.y
                const headY = headPos.y
                const span = Math.hypot(headPos.x - enemy.root.position.x, headPos.z - enemy.root.position.z)
                out.push({
                    id: enemy.npcId,
                    headY: round2(headY),
                    feetY: round2(feetY),
                    span: round2(span),
                    lying: headY - feetY < 0.62 && span > 0.7 && headY - heightAt(enemy.root.position.x, enemy.root.position.z) < 0.85,
                })
            }
            return out
        },
        talkNpc(id: string): boolean {
            if (typeof id !== 'string' || id.length === 0 || options.onEvent == null) return false
            for (let i = 0; i < enemies.length; i++) {
                const npc = enemies[i]
                if (!npc.alive || npc.dying > 0) continue
                if (npc.npcId !== id && npc.id !== id) continue
                const lines = npc.dialogue.length > 0 ? npc.dialogue : ['The day is quiet.']
                const line = lines[npc.talkAt % lines.length]
                npc.talkAt += 1
                options.onEvent({ type: 'talk', npcId: npc.npcId, name: npc.name, line })
                return true
            }
            return false
        },
        frameTalk(id?: string): boolean {
            let npc: Enemy | null = null
            const wanted = typeof id === 'string' && id.length > 0
            for (let i = 0; i < enemies.length; i++) {
                const enemy = enemies[i]
                if (!enemy.alive || enemy.dying > 0) continue
                if (wanted) {
                    if (enemy.npcId === id || enemy.id === id) {
                        npc = enemy
                        break
                    }
                    continue
                }
                npc = enemy
                break
            }
            if (npc == null) return false
            standForTalk(npc)
            return true
        },
        frameBody(id: string): boolean {
            let npc: Enemy | null = null
            for (let i = 0; i < enemies.length; i++) {
                if (enemies[i].npcId !== id && enemies[i].id !== id) continue
                if (enemies[i].dying <= 0) return false
                npc = enemies[i]
                break
            }
            if (npc == null) return false
            talkEnemy = null
            talkGoal = 0
            talkFrom = 0
            talkBlend = 0
            talkStamp = 0
            let view = tumbleView(npc.x, npc.z)
            let bestClear = colliderClearance(npc.x, npc.z)
            if (!view.clear || bestClear < 3) {
                let found = false
                for (let ring = 2; ring <= 10 && !found; ring += 2) {
                    for (let i = 0; i < 8; i++) {
                        const ang = i / 8 * Math.PI * 2 + ring
                        const x = npc.x + Math.sin(ang) * ring
                        const z = npc.z + Math.cos(ang) * ring
                        if (Math.hypot(x, z) > PLAY_RADIUS - 2 || !enemyCanStand(x, z)) continue
                        const room = colliderClearance(x, z)
                        if (room < 3) continue
                        const next = tumbleView(x, z)
                        if (!next.clear) continue
                        npc.x = x
                        npc.z = z
                        npc.root.position.x = x
                        npc.root.position.z = z
                        view = next
                        found = true
                        break
                    }
                }
            }
            watchSide = view.ang
            watchDown = npc
            const stand = watchSide + 2.1
            pos.x = npc.x + Math.sin(stand) * 3.2
            pos.z = npc.z + Math.cos(stand) * 3.2
            pos.y = heightAt(pos.x, pos.z)
            localRoot.position.set(pos.x, pos.y, pos.z)
            localRoot.visible = true
            facing = Math.atan2(npc.x - pos.x, npc.z - pos.z)
            localRoot.rotation.y = facing
            snapCam = true
            return true
        },
        npcs(): {
            id: string
            name: string
            archetype: string
            mood: string
            x: number
            z: number
            health: number
            traits: string[]
            home: string
            relationships: { npcId: string, kind: string, strength: number }[]
            facing: number
        }[] {
            const specs = spec.npcs == null ? [] : spec.npcs
            const out: {
                id: string
                name: string
                archetype: string
                mood: string
                x: number
                z: number
                health: number
                traits: string[]
                home: string
                relationships: { npcId: string, kind: string, strength: number }[]
                facing: number
            }[] = []
            for (let i = 0; i < enemies.length; i++) {
                const enemy = enemies[i]
                if (!enemy.alive || enemy.dying > 0) continue
                let archetype = 'wanderer'
                let traits: string[] = []
                let home = ''
                let relationships: { npcId: string, kind: string, strength: number }[] = []
                for (let s = 0; s < specs.length; s++) {
                    if (specs[s].id !== enemy.npcId) continue
                    archetype = specs[s].archetype
                    traits = specs[s].traits.slice()
                    home = specs[s].home
                    relationships = specs[s].relationships.map(rel => ({
                        npcId: rel.npcId,
                        kind: rel.kind,
                        strength: rel.strength,
                    }))
                    break
                }
                out.push({
                    id: enemy.npcId,
                    name: enemy.name,
                    archetype,
                    mood: enemy.mood,
                    x: round2(enemy.x),
                    z: round2(enemy.z),
                    health: Math.max(0, Math.round(enemy.health)),
                    traits,
                    home,
                    relationships,
                    facing: round2(enemy.yaw),
                })
            }
            return out
        },
        focusSpeaker(id: string | null): void {
            if (typeof id === 'string' && id.length > 0) {
                talkEnemy = null
                for (let i = 0; i < enemies.length; i++) {
                    if (enemies[i].npcId === id || enemies[i].id === id) {
                        talkEnemy = enemies[i]
                        break
                    }
                }
                talkGoal = talkEnemy == null ? 0 : 1
            } else {
                talkGoal = 0
            }
            talkFrom = talkBlend
            talkStamp = performance.now()
            canvas.dataset.talkAt = String(talkStamp)
            if (talkGoal > 0 && talkEnemy != null && talkEnemy.alive) {
                // Frame the speaker before the dialogue panel paints. The
                // panel can appear on the same turn that opens the talk, and
                // a later ease would leave the head low on the screen.
                poseTalk(talkEnemy)
                desiredCam.copy(talkCam)
                camLook.copy(talkLook)
                resolveOcclusion(camLook)
                aimTalkFrom(talkEnemy, desiredCam)
                camera.position.copy(desiredCam)
                camera.lookAt(talkLook.x, talkLook.y, talkLook.z)
                camera.updateMatrixWorld(true)
                talkBlend = 1
                talkFrom = 1
                snapCam = true
            }
        },
        speakerScreen(): { npcId: string, name: string, head: { x: number, y: number }, feet: { x: number, y: number } } | null {
            const enemy = talkEnemy
            if (enemy == null || !enemy.alive) return null
            enemy.root.updateMatrixWorld(true)
            const box = new THREE.Box3().setFromObject(enemy.root)
            const headY = box.isEmpty() ? enemy.root.position.y + 1.5 : box.max.y
            const feetY = box.isEmpty() ? enemy.root.position.y : box.min.y
            return {
                npcId: enemy.npcId,
                name: enemy.name,
                head: projectSpeaker(enemy, headY),
                feet: projectSpeaker(enemy, feetY),
            }
        },
        frameLandmark(id?: string): boolean {
            let mark: { id: string, kind: string, x: number, z: number } | null = null
            if (typeof id === 'string' && id.length > 0) {
                for (let i = 0; i < landmarks.length; i++) {
                    if (landmarks[i].id === id) {
                        mark = landmarks[i]
                        break
                    }
                }
            }
            if (mark == null) {
                for (let i = 0; i < landmarks.length; i++) {
                    if (landmarks[i].kind === 'pond' || landmarks[i].kind === 'dock') {
                        mark = landmarks[i]
                        break
                    }
                }
            }
            if (mark == null && landmarks.length > 0) mark = landmarks[0]
            if (mark == null) return false
            const pondShot = mark.kind === 'pond' || mark.kind === 'dock'
            const ang = Math.atan2(mark.x, mark.z) + (pondShot ? 0.92 : 0)
            const dist = pondShot ? 9.4 : 5.6
            pos.x = mark.x - Math.sin(ang) * dist
            pos.z = mark.z - Math.cos(ang) * dist
            pos.y = heightAt(pos.x, pos.z)
            localRoot.position.set(pos.x, pos.y, pos.z)
            facing = Math.atan2(mark.x - pos.x, mark.z - pos.z)
            localRoot.rotation.y = facing
            camYaw = facing + Math.PI
            camPitch = pondShot ? 0.30 : 0.52
            snapCam = true
            // Project and sample can run before the next animation frame.
            // Snap now so those reads see the landmark camera, not the walk camera.
            placeCamera(0)
            return true
        },
        setRemote(pose: Pose): void {
            if (remoteHas) remoteFrom = renderedRemote()
            else remoteFrom = pose
            remoteTo = pose
            remoteStart = performance.now()
            remoteHas = true
            remoteRoot.visible = true
            const incoming = lookFromPresence(pose)
            const current = remoteRoot.children[0]
            const prev = current != null ? current.userData.look : null
            if (current == null || (incoming != null && (prev == null || !lookEquals(prev, incoming)))) {
                while (remoteRoot.children.length > 0) remoteRoot.remove(remoteRoot.children[0])
                const rebuilt = makeTraveler({ role: 'remote', biome: biomeKind(spec), look: incoming })
                remoteRoot.add(rebuilt.root)
                remoteMixer = rebuilt.mixer
                remoteClips = rebuilt.clips
                remoteClips.idle.play()
            }
        },
        upsertRemotePlayer(player: RemotePlayerInput): void {
            upsertRemotePlayer(player)
        },
        removeRemotePlayer(id: string): void {
            removeRemotePlayer(id)
        },
        clearRemotePlayers(): void {
            clearRemotePlayers()
        },
        setWorldPortals(portals: WorldPortalDef[]): void {
            setWorldPortals(portals)
        },
        setWorldAssets(assets: WorldAssetAttach[]): void {
            setWorldAssets(assets)
        },
        setLocalSpeech(text: string | null): void {
            ensureSpeech().set(text)
        },
        triggerLocalEmote(kind: string): void {
            if (kind === 'wave' || kind === 'dance' || kind === 'cheer') {
                localEmote = kind
                localEmoteUntil = clock.elapsedTime + 2.6
            }
        },
        applyWdl(wdl: WdlV1 | unknown | null): void {
            applyWorldWdl(wdl)
        },
        applyAvatarLook(look: unknown): void {
            applyLocalLook(look)
        },
        speechBubbles(): { id: string, text: string, left: number, top: number, width: number, height: number }[] {
            return listSpeechBubbles()
        },
        nameplateRects(): { id: string, name: string, left: number, top: number, width: number, height: number }[] {
            return listNameplateRects()
        },
        remoteSceneIds(): string[] {
            return remotes == null ? [] : remotes.sceneIds()
        },
        remotePlayers(): { id: string, name: string, x: number, y: number, z: number, emote: string | null }[] {
            return remotes == null ? [] : remotes.list()
        },
        worldGate(): { x: number, z: number } {
            const gate = architecture.gateSpot()
            return { x: gate.x, z: gate.z }
        },
        placeAt(x: number, z: number): void {
            if (!Number.isFinite(x) || !Number.isFinite(z)) return
            pos.x = x
            pos.z = z
            pos.y = heightAt(x, z)
        },
    }
}

type Chest = {
    id: string
    x: number
    z: number
    gems: number
    loot: string
    opened: boolean
    mesh: THREE.Object3D
    lid: THREE.Object3D
    glow: THREE.Mesh
    lidT: number
    block: Circle
}

type Gem = {
    id: string
    x: number
    z: number
    value: number
    phase: number
    alive: boolean
    mesh: THREE.Object3D
}

type Pickup = {
    item: string
    x: number
    z: number
    phase: number
    alive: boolean
    mesh: THREE.Mesh
}

type Enemy = {
    id: string
    npcId: string
    name: string
    group: string
    temperament: WorldSpec['enemies'][number]['temperament']
    mood: NpcState['mood']
    provoke: number
    leash: number
    dialogue: string[]
    talkAt: number
    stars: THREE.Group | null
    loot: string
    dropped: boolean
    behavior: WorldSpec['enemies'][number]['behavior']
    model: WorldSpec['enemies'][number]['model']
    tint: string
    accessory: string
    maxHealth: number
    health: number
    speed: number
    damage: number
    scale: number
    x: number
    z: number
    yaw: number
    alive: boolean
    respawn: number
    goalX: number
    goalZ: number
    goalT: number
    attackWait: number
    windup: number
    dying: number
    flash: number
    flashed: boolean
    weapon: THREE.Group | null
    root: THREE.Group
    mixer: THREE.AnimationMixer | null
    idle: THREE.AnimationAction | null
    walk: THREE.AnimationAction | null
    wasMoving: boolean
    bar: THREE.Group
    barFill: THREE.Mesh
}

type Bolt = {
    mesh: THREE.Mesh
    x: number
    y: number
    z: number
    vx: number
    vz: number
    damage: number
    ttl: number
    team: 'player' | 'enemy'
}

type CharacterLook = { main: string | null, joint: string | null }

function playerLook(spec: WorldSpec): CharacterLook {
    if (spec.player.tint === 'keep') return { main: null, joint: null }
    return { main: spec.player.tint, joint: jointTint(spec.player.tint) }
}

function npcAccessory(spec: WorldSpec, npcId: string): string {
    const cast = spec.npcs == null ? [] : spec.npcs
    for (let i = 0; i < cast.length; i++) {
        if (cast[i].id === npcId) return cast[i].look.accessory
    }
    return 'none'
}

function accessoryKind(kind: string): 'none' | 'hat' | 'cape' | 'horns' | 'halo' | 'scarf' | 'pack' {
    if (kind === 'hat' || kind === 'cape' || kind === 'horns' || kind === 'halo' || kind === 'scarf' || kind === 'pack') return kind
    return 'none'
}

function attachNpcAccessory(root: THREE.Group, kind: string, tint: string): void {
    const previous = root.getObjectByName('accessory')
    if (previous != null && previous.parent != null) previous.parent.remove(previous)
    const mapped = accessoryKind(kind)
    const accessory = makeAccessory(mapped, tint)
    if (accessory == null) return
    const bone = findBone(root, accessoryBone(mapped))
    if (bone != null) bone.add(accessory)
    else {
        accessory.position.y = 1.15
        root.add(accessory)
    }
}

function recolorRoot(root: THREE.Object3D, tint: string): void {
    const color = new THREE.Color(tint).convertSRGBToLinear()
    const skin = new THREE.Color(jointTint(tint)).convertSRGBToLinear()
    root.traverse((obj) => {
        if (obj.name === 'outfit' || obj.name === 'accessory' || obj.name === 'weapon') return
        let skip = false
        let walk: THREE.Object3D | null = obj
        while (walk != null) {
            if (walk.name === 'outfit' || walk.name === 'accessory' || walk.name === 'weapon' || walk.name.indexOf('gear-') === 0) {
                skip = true
                break
            }
            walk = walk.parent
        }
        if (skip) return
        const mesh = obj as THREE.Mesh
        if (mesh.isMesh !== true) return
        const material = mesh.material
        const list = Array.isArray(material) ? material : [material]
        for (let i = 0; i < list.length; i++) {
            const standard = list[i] as THREE.MeshStandardMaterial
            if (standard == null || standard.color == null) continue
            if (standard.color.getHex() === 0x1c1c1c) continue
            if (standard.name === 'M_Joints') standard.color.copy(skin)
            else standard.color.copy(color)
        }
    })
}

function mergeLandmarkMeshes(meshes: THREE.Mesh[]): THREE.Mesh {
    const positions: number[] = []
    const colors: number[] = []
    for (let i = 0; i < meshes.length; i++) {
        const mesh = meshes[i]
        mesh.updateMatrix()
        const geo = mesh.geometry.index != null ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
        geo.applyMatrix4(mesh.matrix)
        const pos = geo.getAttribute('position')
        const mat = mesh.material as THREE.MeshStandardMaterial
        const tint = mat.color
        for (let v = 0; v < pos.count; v++) {
            positions.push(pos.getX(v), pos.getY(v), pos.getZ(v))
            colors.push(tint.r, tint.g, tint.b)
        }
        geo.dispose()
        mesh.geometry.dispose()
    }
    const merged = new THREE.BufferGeometry()
    merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    merged.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    merged.computeVertexNormals()
    const material = new THREE.MeshBasicMaterial({ vertexColors: true })
    material.toneMapped = false
    const out = new THREE.Mesh(merged, material)
    out.receiveShadow = true
    return out
}

function jointTint(tint: string): string {
    const hex = tint.replace('#', '')
    const r = parseInt(hex.slice(0, 2), 16)
    const g = parseInt(hex.slice(2, 4), 16)
    const b = parseInt(hex.slice(4, 6), 16)
    const mix = (channel: number, toward: number): string =>
        Math.round(channel * 0.28 + toward * 0.72).toString(16).padStart(2, '0')
    return '#' + mix(r, 0xe8) + mix(g, 0xc4) + mix(b, 0xa4)
}

export { bindTerrainLayout, terrainHeight }
export { mountWorld as createOpenWorld }

function makeStarGeometry(): THREE.BufferGeometry {
    const shape = new THREE.Shape()
    for (let i = 0; i < 10; i++) {
        const ang = -Math.PI / 2 + i * Math.PI / 5
        const rad = i % 2 === 0 ? 0.11 : 0.045
        const x = Math.cos(ang) * rad
        const y = Math.sin(ang) * rad
        if (i === 0) shape.moveTo(x, y)
        else shape.lineTo(x, y)
    }
    shape.closePath()
    return new THREE.ShapeGeometry(shape)
}

function biomePalette(biome: string): { wall: string, roof: string, timber: string, stone: string, glow: string } {
    if (biome === 'beach' || biome === 'coast') return { wall: '#f0e2c4', roof: '#c46a48', timber: '#8a5a32', stone: '#c4b48a', glow: '#ffe2a0' }
    if (biome === 'volcanic' || biome === 'ember') return { wall: '#6a4a40', roof: '#3a2a28', timber: '#4a3028', stone: '#5a4a46', glow: '#ffb060' }
    if (biome === 'desert' || biome === 'dunes' || biome === 'bazaar') return { wall: '#e6c98a', roof: '#2e7e7b', timber: '#a87848', stone: '#c4a15a', glow: '#ffe27a' }
    if (biome === 'snow' || biome === 'frost') return { wall: '#d9e6f0', roof: '#5e6873', timber: '#6a5848', stone: '#9eb0c2', glow: '#ffe7b0' }
    return { wall: '#eae0ce', roof: '#b6553e', timber: '#6b4a2e', stone: '#8c897e', glow: '#ffe27a' }
}

function spawnPass5aWorld(
    scene: THREE.Scene,
    spec: WorldSpec,
    heightAt: (x: number, z: number) => number,
    colliders: { x: number, z: number, r: number }[],
    foes: NonNullable<WorldSpec['wildFoes']>,
    foeRoots: { [id: string]: THREE.Group }
): void {
    const palette = biomePalette(spec.biome)
    const timberMat = new THREE.MeshStandardMaterial({ color: palette.timber, roughness: 0.86 })
    const buildings = Array.isArray(spec.buildings) ? spec.buildings : []
    for (let i = 0; i < buildings.length; i++) {
        const bld = buildings[i]
        if (bld.kind !== 'well' && bld.kind !== 'stall' && bld.kind !== 'dock') {
            colliders.push({ x: bld.x, z: bld.z, r: Math.max(bld.width, bld.depth) * 0.42 })
        }
    }
    const bridges = Array.isArray(spec.bridgeSpans) ? spec.bridgeSpans : []
    const bridgeParts: THREE.BufferGeometry[] = []
    for (let i = 0; i < bridges.length; i++) {
        const span = bridges[i]
        const deck = new THREE.BoxGeometry(span.width, 0.22, span.length)
        const y = Math.max(span.y, heightAt(span.x, span.z) + 1.4)
        const holder = new THREE.Object3D()
        holder.position.set(span.x, y, span.z)
        holder.rotation.y = span.yaw
        holder.updateMatrix()
        deck.applyMatrix4(holder.matrix)
        const color = new THREE.Color(span.kind === 'stone' ? palette.stone : palette.timber).convertSRGBToLinear()
        const flat = deck.toNonIndexed()
        deck.dispose()
        const count = flat.getAttribute('position').count
        const colors = new Float32Array(count * 3)
        for (let c = 0; c < count; c++) {
            colors[c * 3] = color.r
            colors[c * 3 + 1] = color.g
            colors[c * 3 + 2] = color.b
        }
        flat.setAttribute('color', new THREE.BufferAttribute(colors, 3))
        bridgeParts.push(flat)
    }
    if (bridgeParts.length > 0) {
        const merged = BufferGeometryUtils.mergeBufferGeometries(bridgeParts, false)
        for (let i = 0; i < bridgeParts.length; i++) bridgeParts[i].dispose()
        if (merged != null) {
            const mesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.03 }))
            mesh.castShadow = false
            mesh.receiveShadow = true
            mesh.name = 'pass5a-bridges'
            scene.add(mesh)
        }
    }
    const ups = Array.isArray(spec.updrafts) ? spec.updrafts : []
    if (ups.length > 0) {
        const ringMat = new THREE.MeshBasicMaterial({ color: '#d7f4ff', transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false })
        const rings = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.08, 6, 16), ringMat, ups.length)
        const dummy = new THREE.Object3D()
        for (let i = 0; i < ups.length; i++) {
            dummy.position.set(ups[i].x, ups[i].baseY + 1.2, ups[i].z)
            dummy.rotation.set(Math.PI / 2, 0, 0)
            dummy.scale.setScalar(Math.max(0.4, ups[i].radius * 0.55))
            dummy.updateMatrix()
            rings.setMatrixAt(i, dummy.matrix)
        }
        rings.instanceMatrix.needsUpdate = true
        rings.name = 'updraft-rings'
        rings.frustumCulled = false
        scene.add(rings)
    }
    const launches = Array.isArray(spec.launches) ? spec.launches : []
    if (launches.length > 0) {
        const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.07, 2.4, 6), timberMat, launches.length)
        const socks = new THREE.InstancedMesh(new THREE.ConeGeometry(0.18, 0.7, 6), new THREE.MeshStandardMaterial({ color: '#f2c14e', roughness: 0.6 }), launches.length)
        const dummy = new THREE.Object3D()
        for (let i = 0; i < launches.length; i++) {
            const launch = launches[i]
            const y = heightAt(launch.x, launch.z)
            dummy.position.set(launch.x, y + 1.2, launch.z)
            dummy.rotation.set(0, 0, 0)
            dummy.scale.set(1, 1, 1)
            dummy.updateMatrix()
            poles.setMatrixAt(i, dummy.matrix)
            dummy.position.set(launch.x + Math.sin(launch.yaw) * 0.45, y + 2.15, launch.z + Math.cos(launch.yaw) * 0.45)
            dummy.rotation.set(0, 0, Math.PI / 2)
            dummy.updateMatrix()
            socks.setMatrixAt(i, dummy.matrix)
        }
        poles.instanceMatrix.needsUpdate = true
        socks.instanceMatrix.needsUpdate = true
        poles.name = 'launch-poles'
        socks.name = 'launch-socks'
        scene.add(poles)
        scene.add(socks)
    }
    for (let i = 0; i < foes.length; i++) {
        const foe = foes[i]
        const root = makeWildFoeMesh(foe.kind, spec.biome)
        root.position.set(foe.x, heightAt(foe.x, foe.z), foe.z)
        scene.add(root)
        foeRoots[foe.id] = root
    }
}

function makeWildFoeMesh(kind: string, biome: string): THREE.Group {
    const group = new THREE.Group()
    if (kind === 'moss-slime') {
        const tint = biome === 'snow' ? '#9ad7c8' : biome === 'desert' ? '#c6d46a' : '#3ecf7a'
        const body = new THREE.Mesh(
            new THREE.SphereGeometry(0.55, 10, 8),
            new THREE.MeshStandardMaterial({ color: tint, transparent: true, opacity: 0.82, roughness: 0.35 })
        )
        body.scale.y = 0.78
        body.position.y = 0.42
        const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 6), new THREE.MeshBasicMaterial({ color: '#1d2a22' }))
        const eyeR = eyeL.clone()
        eyeL.position.set(-0.16, 0.5, 0.42)
        eyeR.position.set(0.16, 0.5, 0.42)
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.28, 5), new THREE.MeshStandardMaterial({ color: '#6e8b45' }))
        leaf.position.y = 0.92
        group.add(body, eyeL, eyeR, leaf)
    } else if (kind === 'ruin-construct') {
        const ring = new THREE.Mesh(
            new THREE.TorusGeometry(0.55, 0.1, 6, 14),
            new THREE.MeshStandardMaterial({ color: '#8c897e', roughness: 0.7 })
        )
        ring.position.y = 0.85
        const core = new THREE.Mesh(
            new THREE.SphereGeometry(0.18, 8, 8),
            new THREE.MeshStandardMaterial({ color: '#7ad0c8', emissive: '#3ecfc4', emissiveIntensity: 0.7 })
        )
        core.position.y = 0.85
        group.add(ring, core)
    } else {
        const body = new THREE.Mesh(
            new THREE.BoxGeometry(0.9, 1.15, 0.7),
            new THREE.MeshStandardMaterial({ color: '#7a756c', roughness: 0.92 })
        )
        body.position.y = 0.7
        const moss = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 0.5), new THREE.MeshStandardMaterial({ color: '#6e8b45' }))
        moss.position.y = 1.28
        group.add(body, moss)
    }
    return group
}

function alignGemRing(mesh: THREE.Object3D, x: number, z: number): void {
    const ring = mesh.getObjectByName('gem-ring')
    if (ring == null) return
    const grade = slopeGradient(x, z)
    const tilt = slopeTilt(grade.dx, grade.dz)
    ring.position.y = -0.52
    ring.rotation.set(Math.PI / 2 + tilt.pitch, 0, tilt.roll)
}

function seatPondWaters(
    architecture: ArchitectureHandle,
    marks: { kind: string, x: number, z: number, r: number }[],
    hills: number
): void {
    for (let i = 0; i < architecture.waters.length; i++) {
        const water = architecture.waters[i]
        let best: { kind: string, x: number, z: number, r: number } | null = null
        let bestD = 1e9
        for (let m = 0; m < marks.length; m++) {
            if (marks[m].kind !== 'pond' && marks[m].kind !== 'dock') continue
            const d = Math.hypot(water.mesh.position.x - marks[m].x, water.mesh.position.z - marks[m].z)
            if (d < bestD) {
                bestD = d
                best = marks[m]
            }
        }
        if (best == null) continue
        const waterY = best.kind === 'pond' ? pondWaterY(best, hills) : pondRimY(best, hills) - 0.12
        water.mesh.position.y = waterY
    }
}

function spawnPondBasins(
    scene: THREE.Scene,
    marks: { kind: string, x: number, z: number, r: number }[],
    heightAt: (x: number, z: number) => number,
    spec: WorldSpec
): void {
    const kind = biomeKind(spec)
    const bank = new THREE.Color(kind === 'ember' ? '#5e5250' : kind === 'beach' || kind === 'dunes' ? '#c4b07a' : kind === 'frost' ? '#c5d4e0' : '#6a7a48')
    const wet = new THREE.Color(kind === 'ember' ? '#3a3238' : '#4d6a52')
    bank.convertSRGBToLinear()
    wet.convertSRGBToLinear()
    for (let m = 0; m < marks.length; m++) {
        const mark = marks[m]
        if (mark.kind !== 'pond') continue
        const radius = Math.max(1.6, mark.r) * 1.16
        const rings = 7
        const segs = 28
        const positions: number[] = []
        const colors: number[] = []
        const indices: number[] = []
        for (let ring = 0; ring <= rings; ring++) {
            const t = ring / rings
            const rad = radius * t
            for (let s = 0; s <= segs; s++) {
                const ang = (s / segs) * Math.PI * 2
                const x = mark.x + Math.cos(ang) * rad
                const z = mark.z + Math.sin(ang) * rad
                const y = heightAt(x, z) + 0.015
                positions.push(x, y, z)
                const tint = bank.clone().lerp(wet, 1 - t)
                colors.push(tint.r, tint.g, tint.b)
            }
        }
        const stride = segs + 1
        for (let ring = 0; ring < rings; ring++) {
            for (let s = 0; s < segs; s++) {
                const a = ring * stride + s
                const b = a + stride
                indices.push(a, b, a + 1, a + 1, b, b + 1)
            }
        }
        const geo = new THREE.BufferGeometry()
        geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
        geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
        geo.setIndex(indices)
        geo.computeVertexNormals()
        const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.92,
            metalness: 0,
        }))
        mesh.receiveShadow = true
        mesh.name = 'pond-basin'
        scene.add(mesh)
    }
}

function cullSpawnTrees(foliage: FoliageHandle): void {
    const hide = new THREE.Matrix4().makeScale(0, 0, 0)
    for (let i = foliage.canopies.length - 1; i >= 0; i--) {
        const canopy = foliage.canopies[i]
        const nearSpawn = Math.hypot(canopy.x, canopy.z) < 6.2
        if (!nearSpawn && !inSpawnSightCone(canopy.x, canopy.z)) continue
        canopy.mesh.setMatrixAt(canopy.index, hide)
        canopy.mesh.instanceMatrix.needsUpdate = true
        foliage.canopies.splice(i, 1)
    }
    for (let m = 0; m < foliage.occluders.length; m++) {
        const mesh = foliage.occluders[m]
        const matrix = new THREE.Matrix4()
        const pos = new THREE.Vector3()
        const quat = new THREE.Quaternion()
        const scale = new THREE.Vector3()
        for (let i = 0; i < mesh.count; i++) {
            mesh.getMatrixAt(i, matrix)
            matrix.decompose(pos, quat, scale)
            if (scale.length() < 0.001) continue
            if (Math.hypot(pos.x, pos.z) < 6.2 || inSpawnSightCone(pos.x, pos.z)) {
                mesh.setMatrixAt(i, hide)
            }
        }
        mesh.instanceMatrix.needsUpdate = true
    }
}

function spawnPathStory(
    scene: THREE.Scene,
    spec: WorldSpec,
    heightAt: (x: number, z: number) => number,
    waterMarks: { kind: string, x: number, z: number, r: number }[]
): void {
    const paths = Array.isArray(spec.paths) ? spec.paths : []
    const dummy = new THREE.Object3D()
    const lanternCount = 18
    const cairnCount = 14
    const signCount = 8
    const bloomCount = 36
    const rockCount = 16
    const wood = new THREE.MeshStandardMaterial({ color: '#6b4a2e', roughness: 0.86, metalness: 0 })
    const glow = new THREE.MeshStandardMaterial({ color: '#ffe27a', emissive: '#ffcc66', emissiveIntensity: 0.35, roughness: 0.45 })
    const stone = new THREE.MeshStandardMaterial({ color: '#8c897e', roughness: 0.92, metalness: 0.02 })
    const moss = new THREE.MeshStandardMaterial({ color: '#6e8b45', roughness: 0.9 })
    const petal = new THREE.MeshStandardMaterial({ color: '#f2d56a', roughness: 0.7 })
    const postGeo = new THREE.CylinderGeometry(0.045, 0.06, 1.05, 5)
    postGeo.translate(0, 0.52, 0)
    const lampGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16)
    lampGeo.translate(0, 1.12, 0)
    const cairnGeo = new THREE.DodecahedronGeometry(0.16, 0)
    cairnGeo.translate(0, 0.12, 0)
    const signGeo = new THREE.BoxGeometry(0.42, 0.12, 0.04)
    signGeo.translate(0.18, 0.92, 0)
    const bloomGeo = new THREE.ConeGeometry(0.05, 0.16, 4)
    bloomGeo.translate(0, 0.08, 0)
    const rockGeo = new THREE.DodecahedronGeometry(0.22, 0)
    rockGeo.scale(1.15, 0.62, 0.95)
    rockGeo.translate(0, 0.1, 0)
    const posts = new THREE.InstancedMesh(postGeo, wood, lanternCount)
    const lamps = new THREE.InstancedMesh(lampGeo, glow, lanternCount)
    const cairns = new THREE.InstancedMesh(cairnGeo, stone, cairnCount)
    const mossCaps = new THREE.InstancedMesh(cairnGeo, moss, cairnCount)
    const signs = new THREE.InstancedMesh(signGeo, wood, signCount)
    const blooms = new THREE.InstancedMesh(bloomGeo, petal, bloomCount)
    const rocks = new THREE.InstancedMesh(rockGeo, stone, rockCount)
    posts.name = 'path-lanterns'
    lamps.name = 'path-lantern-glow'
    cairns.name = 'path-cairns'
    signs.name = 'path-signs'
    blooms.name = 'ridge-blooms'
    rocks.name = 'ridge-rocks'
    posts.castShadow = false
    cairns.castShadow = false
    rocks.castShadow = false

    function blocked(x: number, z: number): boolean {
        if (Math.hypot(x, z) < 7.5) return true
        if (Math.hypot(x, z) > PLAY_RADIUS - 4) return true
        for (let i = 0; i < waterMarks.length; i++) {
            const mark = waterMarks[i]
            const pad = mark.kind === 'pond' || mark.kind === 'dock' ? 1.1 : 0.8
            if (Math.hypot(x - mark.x, z - mark.z) < mark.r + pad) return true
        }
        return false
    }

    let lanterns = 0
    let cairnPlaced = 0
    let signsPlaced = 0
    for (let p = 0; p < paths.length; p++) {
        const points = paths[p].points
        if (points == null || points.length < 2) continue
        let walked = 0
        for (let i = 1; i < points.length; i++) {
            const ax = points[i - 1].x
            const az = points[i - 1].z
            const bx = points[i].x
            const bz = points[i].z
            const seg = Math.hypot(bx - ax, bz - az)
            walked += seg
            if (walked < 11) continue
            walked = 0
            const dx = bx - ax
            const dz = bz - az
            const len = Math.max(0.001, Math.hypot(dx, dz))
            const side = (p + i) % 2 === 0 ? 1 : -1
            const x = bx + (-dz / len) * 2.55 * side
            const z = bz + (dx / len) * 2.55 * side
            if (blocked(x, z)) continue
            const y = heightAt(x, z)
            dummy.position.set(x, y, z)
            dummy.rotation.set(0, Math.atan2(dx, dz), 0)
            dummy.scale.setScalar(1)
            dummy.updateMatrix()
            if (lanterns < lanternCount && (i + p) % 2 === 0) {
                posts.setMatrixAt(lanterns, dummy.matrix)
                lamps.setMatrixAt(lanterns, dummy.matrix)
                lanterns += 1
            } else if (cairnPlaced < cairnCount) {
                dummy.scale.setScalar(0.9 + (i % 3) * 0.08)
                dummy.updateMatrix()
                cairns.setMatrixAt(cairnPlaced, dummy.matrix)
                dummy.position.y = y + 0.16
                dummy.scale.setScalar(0.55)
                dummy.updateMatrix()
                mossCaps.setMatrixAt(cairnPlaced, dummy.matrix)
                cairnPlaced += 1
            }
            if (signsPlaced < signCount && i === Math.floor(points.length / 2)) {
                dummy.position.set(x, y, z)
                dummy.rotation.set(0, Math.atan2(dx, dz) + side * 0.4, 0)
                dummy.scale.setScalar(1)
                dummy.updateMatrix()
                signs.setMatrixAt(signsPlaced, dummy.matrix)
                signsPlaced += 1
            }
        }
    }
    posts.count = lanterns
    lamps.count = lanterns
    cairns.count = cairnPlaced
    mossCaps.count = cairnPlaced
    signs.count = signsPlaced
    posts.instanceMatrix.needsUpdate = true
    lamps.instanceMatrix.needsUpdate = true
    cairns.instanceMatrix.needsUpdate = true
    mossCaps.instanceMatrix.needsUpdate = true
    signs.instanceMatrix.needsUpdate = true

    let bloomPlaced = 0
    let rockPlaced = 0
    const seed = typeof spec.seed === 'number' ? spec.seed : 1
    for (let i = 0; i < 80 && (bloomPlaced < bloomCount || rockPlaced < rockCount); i++) {
        const ang = (i * 2.399 + seed * 0.01) % (Math.PI * 2)
        const rad = 28 + (i % 9) * 6.4
        const x = Math.cos(ang) * rad
        const z = Math.sin(ang) * rad
        if (blocked(x, z)) continue
        const y = heightAt(x, z)
        dummy.position.set(x, y, z)
        dummy.rotation.set(0, ang, 0)
        dummy.scale.setScalar(0.85 + (i % 4) * 0.08)
        dummy.updateMatrix()
        if (bloomPlaced < bloomCount && i % 2 === 0) {
            blooms.setMatrixAt(bloomPlaced, dummy.matrix)
            bloomPlaced += 1
        } else if (rockPlaced < rockCount) {
            rocks.setMatrixAt(rockPlaced, dummy.matrix)
            rockPlaced += 1
        }
    }
    blooms.count = bloomPlaced
    rocks.count = rockPlaced
    blooms.instanceMatrix.needsUpdate = true
    rocks.instanceMatrix.needsUpdate = true
    if (lanterns > 0) {
        scene.add(posts)
        scene.add(lamps)
    }
    if (cairnPlaced > 0) {
        scene.add(cairns)
        scene.add(mossCaps)
    }
    if (signsPlaced > 0) scene.add(signs)
    if (bloomPlaced > 0) scene.add(blooms)
    if (rockPlaced > 0) scene.add(rocks)
}

function makeGround(spec: WorldSpec, pixels: Uint8Array, marks: { kind: string, x: number, z: number, r: number }[], segments?: number): THREE.Mesh {
    bindTerrainLayout(spec)
    const size = WORLD_GROUND_SIZE
    const seg = segments != null && segments > 8 ? segments : WORLD_GROUND_SEGMENTS
    const geo = new THREE.PlaneGeometry(size, size, seg, seg)
    geo.rotateX(-Math.PI / 2)
    const positions = geo.attributes.position
    const colors = new Float32Array(positions.count * 3)
    const kind = biomeKind(spec)
    const low = new THREE.Color(spec.palette.low)
    const high = new THREE.Color(kind === 'beach' || kind === 'dunes' || kind === 'bazaar' ? spec.palette.low : spec.palette.high)
    if (kind === 'beach' || kind === 'dunes' || kind === 'bazaar') high.offsetHSL(0.02, -0.08, 0.12)
    const bank = new THREE.Color(spec.palette.rock)
    low.convertSRGBToLinear()
    high.convertSRGBToLinear()
    bank.convertSRGBToLinear()
    const tint = new THREE.Color()
    const posArr = positions.array as Float32Array
    for (let i = 0; i < positions.count; i++) {
        const x = posArr[i * 3]
        const z = posArr[i * 3 + 2]
        posArr[i * 3 + 1] = terrainHeight(x, z, spec.hills)
        const n = Math.sin(x * 0.47) * Math.cos(z * 0.41) * 0.5 + 0.5
        tint.copy(low).lerp(high, n)
        const r = Math.hypot(x, z)
        if (r > RIM_START) tint.lerp(bank, clamp((r - RIM_START) / 18, 0, 1))
        colors[i * 3] = tint.r
        colors[i * 3 + 1] = tint.g
        colors[i * 3 + 2] = tint.b
    }
    positions.needsUpdate = true
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geo.computeVertexNormals()
    const tex = textureFromPixels(pixels)
    const mat = new THREE.MeshStandardMaterial({
        map: tex,
        vertexColors: true,
        roughness: 0.9,
        metalness: 0.02,
    })
    applyTerrainArt(mat, spec, marks, kind)
    const mesh = new THREE.Mesh(geo, mat)
    mesh.receiveShadow = true
    mesh.name = 'ground'
    return mesh
}

function paintGround(mesh: THREE.Mesh, spec: WorldSpec, pixels: Uint8Array, marks: { kind: string, x: number, z: number, r: number }[]): void {
    bindTerrainLayout(spec)
    const geo = mesh.geometry
    const positions = geo.attributes.position
    let colors = geo.attributes.color
    if (colors == null) {
        colors = new THREE.BufferAttribute(new Float32Array(positions.count * 3), 3)
        geo.setAttribute('color', colors)
    }
    const kind = biomeKind(spec)
    const low = new THREE.Color(spec.palette.low)
    const high = new THREE.Color(kind === 'beach' || kind === 'dunes' || kind === 'bazaar' ? spec.palette.low : spec.palette.high)
    if (kind === 'beach' || kind === 'dunes' || kind === 'bazaar') high.offsetHSL(0.02, -0.08, 0.12)
    const bank = new THREE.Color(spec.palette.rock)
    low.convertSRGBToLinear()
    high.convertSRGBToLinear()
    bank.convertSRGBToLinear()
    const tint = new THREE.Color()
    const posArr = positions.array as Float32Array
    const colArr = colors.array as Float32Array
    for (let i = 0; i < positions.count; i++) {
        const x = posArr[i * 3]
        const z = posArr[i * 3 + 2]
        posArr[i * 3 + 1] = terrainHeight(x, z, spec.hills)
        const n = Math.sin(x * 0.47) * Math.cos(z * 0.41) * 0.5 + 0.5
        tint.copy(low).lerp(high, n)
        const r = Math.hypot(x, z)
        if (r > RIM_START) tint.lerp(bank, clamp((r - RIM_START) / 18, 0, 1))
        colArr[i * 3] = tint.r
        colArr[i * 3 + 1] = tint.g
        colArr[i * 3 + 2] = tint.b
    }
    positions.needsUpdate = true
    geo.computeVertexNormals()
    colors.needsUpdate = true
    const mat = mesh.material as THREE.MeshStandardMaterial
    if (mat.map != null) mat.map.dispose()
    mat.map = textureFromPixels(pixels)
    updateTerrainArt(mat, spec, marks, kind)
    mat.needsUpdate = true
}

function makeArtSprite(url: string, width: number, height: number): THREE.Sprite {
    const tex = new THREE.TextureLoader().load(url)
    tex.encoding = THREE.sRGBEncoding
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })
    const sprite = new THREE.Sprite(mat)
    sprite.scale.set(width, height, 1)
    sprite.position.y = height * 0.48
    sprite.frustumCulled = false
    sprite.name = 'painted-enemy'
    return sprite
}

function dressWeapon(group: THREE.Group, url: string): void {
    group.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (mesh.isMesh === true) mesh.visible = false
    })
    const tex = new THREE.TextureLoader().load(url)
    tex.encoding = THREE.sRGBEncoding
    const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
    })
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.78), mat)
    plane.position.set(0, 0, 0.42)
    plane.frustumCulled = false
    plane.name = 'painted-weapon'
    group.add(plane)
}

function textureFromPixels(pixels: Uint8Array): THREE.DataTexture {
    const tex = new THREE.DataTexture(pixels, TEXTURE_SIZE, TEXTURE_SIZE, THREE.RGBAFormat)
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
    tex.repeat.set(32, 32)
    tex.encoding = THREE.sRGBEncoding
    tex.anisotropy = 4
    tex.flipY = true
    tex.magFilter = THREE.LinearFilter
    tex.minFilter = THREE.LinearMipmapLinearFilter
    tex.generateMipmaps = true
    tex.needsUpdate = true
    return tex
}

function prefersReducedMotion(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
    try {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches
    } catch (err) {
        return false
    }
}

function paintSky(mesh: THREE.Mesh, sky: WorldSpec['sky']): void {
    const geo = mesh.geometry
    const pos = geo.attributes.position
    let colors = geo.attributes.color
    if (colors == null) {
        colors = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3)
        geo.setAttribute('color', colors)
    }
    const top = new THREE.Color(sky.top)
    const horizon = new THREE.Color(sky.horizon)
    const ground = new THREE.Color(sky.ground)
    top.convertSRGBToLinear()
    horizon.convertSRGBToLinear()
    ground.convertSRGBToLinear()
    const tint = new THREE.Color()
    for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i) / 180
        if (y > 0) tint.copy(horizon).lerp(top, clamp(y / 0.55, 0, 1))
        else tint.copy(ground).lerp(horizon, clamp((y + 0.25) / 0.25, 0, 1))
        colors.setXYZ(i, tint.r, tint.g, tint.b)
    }
    colors.needsUpdate = true
}

function makeSky(sky: WorldSpec['sky']): THREE.Mesh {
    const geo = new THREE.SphereGeometry(180, 20, 12)
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.frustumCulled = false
    mesh.renderOrder = -1
    paintSky(mesh, sky)
    return mesh
}

type Canopy = {
    mesh: THREE.InstancedMesh
    index: number
    x: number
    y: number
    z: number
    radius: number
}

function addProps(
    scene: THREE.Scene,
    root: THREE.Object3D,
    colliders: Circle[],
    placements: Placement[],
    hills: number,
    occluders: THREE.InstancedMesh[],
    canopies: Canopy[],
    fadeGroups: Map<string, { mesh: THREE.InstancedMesh, index: number }[]>,
    fadeGroupOf: Map<string, string>,
    waterMarks: { id: string, kind: string, x: number, z: number, r: number }[],
    spec: WorldSpec,
    art: WorldArtHandle
): void {
    root.updateMatrixWorld(true)
    const kept: Placement[] = []
    for (let i = 0; i < placements.length; i++) {
        const spot = placements[i]
        if (/Tree/.test(spot.asset) && inWater(spot.x, spot.z, waterMarks, 0.85)) continue
        kept.push(spot)
    }
    placements = kept
    const counts = new Map<string, number>()
    for (let i = 0; i < placements.length; i++) {
        const name = placements[i].asset
        counts.set(name, (counts.get(name) || 0) + 1)
    }
    const protos = new Map<string, PropProto>()
    for (let i = 0; i < root.children.length; i++) {
        const child = root.children[i]
        const count = counts.get(child.name) || 0
        if (count === 0) continue
        protos.set(child.name, prepareProto(child, count))
    }
    const dummy = new THREE.Object3D()
    for (let i = 0; i < placements.length; i++) {
        const spot = placements[i]
        const info = ASSET_INFO[spot.asset]
        const proto = protos.get(spot.asset)
        if (info == null || proto == null) continue
        const scale = (info.targetHeight / proto.height) * spot.scale
        placeOne(proto, info, spot.x, spot.z, spot.yaw, scale, hills, dummy, colliders, canopies, fadeGroups, fadeGroupOf)
    }
    protos.forEach((proto) => {
        for (let p = 0; p < proto.parts.length; p++) {
            const mesh = proto.parts[p].mesh
            mesh.instanceMatrix.needsUpdate = true
            mesh.frustumCulled = false
            if (proto.castShadow && !proto.parts[p].cutout) {
                mesh.castShadow = true
                mesh.receiveShadow = true
            }
            if (mesh.parent == null) scene.add(mesh)
            const homes: { x: number, z: number, matrix: THREE.Matrix4 }[] = []
            const mat4 = new THREE.Matrix4()
            const posAttr = new THREE.Vector3()
            for (let n = 0; n < mesh.count; n++) {
                mesh.getMatrixAt(n, mat4)
                posAttr.setFromMatrixPosition(mat4)
                homes.push({ x: posAttr.x, z: posAttr.z, matrix: mat4.clone() })
            }
            mesh.userData.homes = homes
            occluders.push(mesh)
            if (proto.parts[p].cutout) {
                const mat = mesh.material as THREE.MeshStandardMaterial
                const foliage = foliageTintFor(biomeKind(spec), spec.palette.high)
                applyFoliageLook(mat, foliage, true)
                art.windMats.push(mat)
                varyInstanceColors(mesh, foliage, (spec.seed || 1) + p * 17)
            }
        }
    })
}

type ProtoPart = {
    mesh: THREE.InstancedMesh
    cutout: boolean
    canopy: boolean
}
type PropProto = {
    height: number
    parts: ProtoPart[]
    cursor: number
    capacity: number
    castShadow: boolean
}

function prepareProto(node: THREE.Object3D, capacity: number): PropProto {
    const geoms: THREE.BufferGeometry[] = []
    const mats: THREE.Material[] = []
    node.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (mesh.isMesh !== true) return
        const geom = mesh.geometry.clone()
        geom.applyMatrix4(mesh.matrixWorld)
        geoms.push(geom)
        const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
        tuneMaterial(mat, node.name)
        mats.push(mat)
        mesh.geometry.dispose()
    })
    const box = new THREE.Box3()
    for (let i = 0; i < geoms.length; i++) {
        geoms[i].computeBoundingBox()
        box.union(geoms[i].boundingBox)
    }
    const height = Math.max(0.001, box.max.y - box.min.y)
    const cx = (box.min.x + box.max.x) / 2
    const cz = (box.min.z + box.max.z) / 2
    const info = ASSET_INFO[node.name as Placement['asset']]
    const parts: ProtoPart[] = []
    for (let i = 0; i < geoms.length; i++) {
        geoms[i].translate(-cx, -box.min.y, -cz)
        const mesh = new THREE.InstancedMesh(geoms[i], mats[i], capacity)
        mesh.count = 0
        const cutout = isCutoutName(mats[i].name) || isCutoutName(node.name)
        const isTree = /tree/i.test(node.name)
        const tree = cutout && isTree
        const fadeKind = tree ? 'tree' : cutout ? 'cover' : 'solid'
        mesh.userData.occluder = cutout ? 'canopy' : 'solid'
        mesh.userData.fadeKind = fadeKind
        mesh.userData.fadeable = shouldFadeKind(fadeKind)
        mesh.userData.treeName = isTree ? node.name : ''
        parts.push({ mesh, cutout, canopy: tree })
    }
    return { height, parts, cursor: 0, capacity, castShadow: info == null ? true : info.castShadow }
}

function placeOne(
    proto: PropProto,
    info: { collide: number, targetHeight: number },
    x: number,
    z: number,
    yaw: number,
    scale: number,
    hills: number,
    dummy: THREE.Object3D,
    colliders: Circle[],
    canopies: Canopy[],
    fadeGroups: Map<string, { mesh: THREE.InstancedMesh, index: number }[]>,
    fadeGroupOf: Map<string, string>
): void {
    if (proto.cursor >= proto.capacity) return
    const y = terrainHeight(x, z, hills)
    dummy.position.set(x, y, z)
    dummy.rotation.set(0, yaw, 0)
    dummy.scale.setScalar(scale)
    dummy.updateMatrix()
    const index = proto.cursor
    const linked: { mesh: THREE.InstancedMesh, index: number }[] = []
    for (let p = 0; p < proto.parts.length; p++) {
        const mesh = proto.parts[p].mesh
        mesh.setMatrixAt(index, dummy.matrix)
        mesh.count = index + 1
        if (typeof mesh.userData.treeName === 'string' && mesh.userData.treeName.length > 0) {
            linked.push({ mesh: mesh, index: index })
        }
    }
    if (linked.length > 0) {
        const id = String(linked[0].mesh.userData.treeName) + '#' + index
        fadeGroups.set(id, linked)
        for (let i = 0; i < linked.length; i++) {
            fadeGroupOf.set(linked[i].mesh.uuid + ':' + index, id)
        }
    }
    proto.cursor += 1
    const worldHeight = proto.height * scale
    for (let p = 0; p < proto.parts.length; p++) {
        if (!proto.parts[p].canopy) continue
        canopies.push({
            mesh: proto.parts[p].mesh,
            index: index,
            x: x,
            y: y + worldHeight * 0.62,
            z: z,
            radius: Math.max(0.8, worldHeight * 0.4),
        })
    }
    if (info.collide > 0) {
        const base = info.targetHeight / proto.height
        colliders.push({ x, z, r: info.collide * (scale / Math.max(0.001, base)) })
    }
}

function tuneMaterial(mat: THREE.Material, nodeName: string): void {
    const standard = mat as THREE.MeshStandardMaterial
    const cutout = isCutoutName(standard.name) || isCutoutName(nodeName)
    standard.metalness = 0
    standard.roughness = 1
    standard.transparent = false
    if (cutout) {
        standard.alphaTest = 0.4
        standard.side = THREE.DoubleSide
        standard.depthWrite = true
    } else {
        standard.alphaTest = 0
        standard.side = THREE.FrontSide
    }
    if (standard.map != null) {
        standard.map.encoding = THREE.sRGBEncoding
        standard.map.anisotropy = 4
    }
}

function isCutoutName(name: string): boolean {
    // The nature kit spells the canopy material "Leaves", which does not contain "leaf".
    return /leaf|leave|flower|grass|clover/i.test(name || '')
}

function adoptCharacter(
    root: THREE.Object3D,
    animations: THREE.AnimationClip[],
    look: CharacterLook
): { root: THREE.Object3D, mixer: THREE.AnimationMixer, clips: ClipSet } {
    root.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (mesh.isMesh !== true) return
        mesh.castShadow = true
        mesh.receiveShadow = true
        mesh.frustumCulled = false
        const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
        const cloned = list.map((mat) => {
            const copy = mat.clone() as THREE.MeshStandardMaterial
            if (look.main != null && copy.name === 'M_Main') {
                copy.color.set(look.main).convertSRGBToLinear()
                copy.roughness = 0.58
                copy.metalness = 0.04
            }
            if (look.joint != null && copy.name === 'M_Joints') {
                copy.color.set(look.joint).convertSRGBToLinear()
                copy.roughness = 0.48
            }
            return copy
        })
        mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0]
    })
    const mixer = new THREE.AnimationMixer(root)
    const byName = (name: string): THREE.AnimationClip => {
        const found = animations.find(clip => clip.name === name)
        if (found != null) return found
        return animations[0]
    }
    const once = (clip: THREE.AnimationClip): THREE.AnimationAction => {
        const action = mixer.clipAction(clip)
        action.setLoop(THREE.LoopOnce, 1)
        action.clampWhenFinished = true
        return action
    }
    const loop = (clip: THREE.AnimationClip): THREE.AnimationAction => {
        const action = mixer.clipAction(clip)
        action.setLoop(THREE.LoopRepeat, Infinity)
        return action
    }
    return {
        root,
        mixer,
        clips: {
            idle: loop(byName('Idle_Loop')),
            walk: loop(byName('Walk_Loop')),
            run: loop(byName('Sprint_Loop')),
            jumpStart: once(byName('Jump_Start')),
            jumpLoop: loop(byName('Jump_Loop')),
            jumpLand: once(byName('Jump_Land')),
        },
    }
}

function makeFallback(): THREE.Group {
    const group = new THREE.Group()
    const mat = new THREE.MeshStandardMaterial({ color: 0xcc7a2e, roughness: 0.55 })
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 1.05, 12), mat)
    body.position.y = 0.85
    body.castShadow = true
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), mat)
    head.position.y = 1.55
    head.castShadow = true
    group.add(body, head)
    return group
}

function disposeScene(scene: THREE.Scene): void {
    const seen = new Set<unknown>()
    scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (mesh.isMesh !== true) return
        disposeOnce(seen, mesh.geometry)
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
        for (let i = 0; i < mats.length; i++) {
            const mat = mats[i] as THREE.MeshStandardMaterial
            disposeOnce(seen, mat.map)
            disposeOnce(seen, mat)
        }
    })
}

function disposeOnce(seen: Set<unknown>, resource: { dispose?: () => void }): void {
    if (resource == null || resource.dispose == null || seen.has(resource)) return
    seen.add(resource)
    resource.dispose()
}

function padMaterial(hex: string, water: boolean): THREE.Material {
    const color = new THREE.Color(hex)
    color.convertSRGBToLinear()
    const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: water,
        opacity: water ? 0.92 : 1,
    })
    // The hex is the color we want on screen. Tone mapping treats an unlit
    // dark fill as bright radiance and lifts it above the grass.
    mat.toneMapped = false
    return mat
}

function readCanvas(renderer: THREE.WebGLRenderer, canvas: HTMLCanvasElement, x: number, y: number): { r: number, g: number, b: number, luma: number } {
    const gl = renderer.getContext()
    const rect = canvas.getBoundingClientRect()
    const bufW = gl.drawingBufferWidth
    const bufH = gl.drawingBufferHeight
    const width = rect.width > 1 ? rect.width : canvas.clientWidth
    const height = rect.height > 1 ? rect.height : canvas.clientHeight
    const px = Math.round((x - rect.left) / width * bufW)
    const py = Math.round(bufH - (y - rect.top) / height * bufH)
    const size = 5
    const ox = Math.max(0, Math.min(bufW - size, px - 2))
    const oy = Math.max(0, Math.min(bufH - size, py - 2))
    const pixels = new Uint8Array(size * size * 4)
    gl.readPixels(ox, oy, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    let r = 0
    let g = 0
    let b = 0
    const count = size * size
    for (let i = 0; i < count; i++) {
        r += pixels[i * 4]
        g += pixels[i * 4 + 1]
        b += pixels[i * 4 + 2]
    }
    const rn = r / count / 255
    const gn = g / count / 255
    const bn = b / count / 255
    const lin = (channel: number): number => (
        channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4)
    )
    const luma = 0.2126 * lin(rn) + 0.7152 * lin(gn) + 0.0722 * lin(bn)
    return {
        r: Math.round(rn * 1000) / 1000,
        g: Math.round(gn * 1000) / 1000,
        b: Math.round(bn * 1000) / 1000,
        luma: Math.round(luma * 1000) / 1000,
    }
}

function landmarkStyle(kind: string, biome: string): { fill: string, rim: string, water: boolean } {
    if (kind === 'pond' || kind === 'dock') return { fill: '#0b3e52', rim: '#041820', water: true }
    if (kind === 'grove') return { fill: '#2a3a24', rim: '#1e2c1a', water: false }
    if (biome === 'beach' || biome === 'dunes' || biome === 'bazaar') {
        if (kind === 'well' || kind === 'shrine') return { fill: '#cbb892', rim: '#b7a47a', water: false }
        if (kind === 'camp') return { fill: '#d8c48a', rim: '#c4b07a', water: false }
        return { fill: '#d2c094', rim: '#bba87c', water: false }
    }
    if (biome === 'ember') {
        return { fill: '#3a2e2a', rim: '#2a2220', water: false }
    }
    if (kind === 'well' || kind === 'shrine') return { fill: '#6d6248', rim: '#534a38', water: false }
    if (kind === 'camp') return { fill: '#5a4a38', rim: '#433628', water: false }
    if (kind === 'bridge') return { fill: '#6a5844', rim: '#4e4032', water: false }
    return { fill: '#4a4034', rim: '#383028', water: false }
}

function assetUrl(file: string): string {
    return '/open-world/' + file
}

function isMobileGpu(): boolean {
    if (typeof window === 'undefined') return false
    try {
        if (window.matchMedia != null && window.matchMedia('(pointer: coarse)').matches) return true
    } catch (_err) {
        // matchMedia can throw in odd embeds; fall through to width.
    }
    return window.innerWidth < 900
}

function dampAngle(current: number, target: number, dt: number, lambda: number): number {
    const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current))
    return current + delta * (1 - Math.exp(-lambda * dt))
}

function lerpAngle(a: number, b: number, t: number): number {
    return a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value))
}

function round2(value: number): number {
    return Math.round(value * 100) / 100
}

type DressPart = {
    shape: 'box' | 'cyl'
    ox: number
    oy: number
    oz: number
    sx: number
    sy: number
    sz: number
    color: string
}

function dressParts(kind: string, color: string, accent: string): DressPart[] {
    if (kind === 'hut') {
        return [
            { shape: 'box', ox: 0, oy: 0, oz: 0, sx: 1.7, sy: 1.45, sz: 1.45, color },
            { shape: 'box', ox: 0, oy: 1.45, oz: 0, sx: 2.0, sy: 0.42, sz: 1.7, color: accent },
        ]
    }
    if (kind === 'stall') {
        return [
            { shape: 'box', ox: 0, oy: 0, oz: 0, sx: 1.4, sy: 0.85, sz: 0.85, color },
            { shape: 'box', ox: 0, oy: 1.02, oz: 0.12, sx: 1.9, sy: 0.1, sz: 1.2, color: accent },
        ]
    }
    if (kind === 'dock') {
        return [
            { shape: 'box', ox: 0, oy: 0, oz: 0, sx: 0.95, sy: 0.12, sz: 2.2, color },
            { shape: 'box', ox: -0.38, oy: 0.12, oz: 0.9, sx: 0.12, sy: 0.48, sz: 0.12, color: accent },
            { shape: 'box', ox: 0.38, oy: 0.12, oz: 0.9, sx: 0.12, sy: 0.48, sz: 0.12, color: accent },
        ]
    }
    return [{ shape: 'cyl', ox: 0, oy: 0, oz: 0, sx: 0.28, sy: 0.42, sz: 0.28, color }]
}

function appendDressPart(
    positions: number[],
    colors: number[],
    part: DressPart,
    x: number,
    y: number,
    z: number,
    yaw: number,
    scale: number,
): void {
    const geo = part.shape === 'cyl'
        ? new THREE.CylinderGeometry(part.sx * scale, part.sx * scale * 0.85, part.sy * scale, 6)
        : new THREE.BoxGeometry(part.sx * scale, part.sy * scale, part.sz * scale)
    geo.translate(part.ox * scale, part.oy * scale + (part.sy * scale) / 2, part.oz * scale)
    geo.rotateY(yaw)
    geo.translate(x, y, z)
    const flat = geo.toNonIndexed()
    const pos = flat.getAttribute('position')
    const tint = new THREE.Color(part.color).convertSRGBToLinear()
    for (let i = 0; i < pos.count; i++) {
        positions.push(pos.getX(i), pos.getY(i), pos.getZ(i))
        colors.push(tint.r, tint.g, tint.b)
    }
    geo.dispose()
    flat.dispose()
}

function spawnDressing(
    spec: WorldSpec,
    scene: THREE.Scene,
    colliders: Circle[],
    heightAt: (x: number, z: number) => number,
): void {
    const props = spec.dressing != null ? spec.dressing.props : null
    if (props == null || props.length === 0) return
    const positions: number[] = []
    const colors: number[] = []
    for (let i = 0; i < props.length; i++) {
        const prop = props[i]
        colliders.push({ x: prop.x, z: prop.z, r: prop.collide })
        const parts = dressParts(prop.kind, prop.color, prop.accent)
        const y = heightAt(prop.x, prop.z)
        for (let p = 0; p < parts.length; p++) {
            appendDressPart(positions, colors, parts[p], prop.x, y, prop.z, prop.yaw, prop.scale)
        }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geo.computeVertexNormals()
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.name = 'dressing'
    scene.add(mesh)
}
