import { Capacitor } from '@capacitor/core'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import React, { FormEvent, useEffect, useRef, useState } from 'react'
import styled from 'styled-components'
import { clearDataEvent, emitDataEvent, onDataEvent } from '../../connection/dataConn'
import { aiState, imagineWorld, prefetchTalk } from './api'
import { mergeLayer } from './merge'
import { WorldProgress, WorldSave } from './asset-store'
import { choose as chooseLine, startTurn } from './dialogue'
import {
    hintFor,
    offersFor,
    questReducer,
    Quest,
    QuestProgress,
    startProgress,
    trackerRows,
} from './quests'
import { emptyWallet, Wallet } from './gems'
import { budgetPoints, buyFromTrader, findDef, ItemDef, ItemIcon, RARITY_COLOR } from './items'
import { NpcSpec } from './npc'
import { RelationMap } from './relations'
import {
    addItem,
    Bag,
    baseStats,
    catalogFrom,
    CatalogEntry,
    emptyBag,
    emptyLoadout,
    equip,
    gearBonus,
    Loadout,
    removeItem,
    Slot,
    statTotals,
    consumeItem,
    unequip,
    weaponEquipped,
} from './game'
import { abilityFromKey, battleActionFromKey, jumpPressed } from './input'
import {
    AbilityId,
    AbilityState,
    absorbAegisHit,
    aegisActive,
    castAbility,
    emptyAbilityState,
    snapshotAbilities,
    tickAbilities,
} from './abilities'
import {
    BattleState,
    act as battleAct,
    dismissVictory,
    emptyBattle,
    flee as battleFlee,
    lockOn,
    maybeEngage,
    nearestHostile,
    train as battleTrain,
    triggerVictory,
    selectTarget,
    cycleTarget,
} from './battle'
import { chestReward } from './aidyn-combat'
import { chestAlreadyOpen, mergeCollectedWithChests, normalizeOpenedChests } from './save-progress'
import BattleOverlay from './BattleOverlay'
import ChestStoryOverlay from './ChestStoryOverlay'
import WorldChat from './WorldChat'
import WorldsHubModal from './WorldsHubModal'
import { loadLook, normalizeAvatarLook, saveLook, AvatarLook } from './avatar-look'
import { parseChatInput, WorldChatEntry } from './world-host'
import {
    advanceOnboarding,
    currentStep,
    detectOnboardingEvent,
    OnboardingState,
    skipOnboarding,
    startOnboarding,
    worldGateSpot,
} from './onboarding'
import { selectGoalRibbon } from './goal-ribbon'
import { joinFriendPlan } from './friends'
import { addFriend, listFriends } from './friends-store'
import { normalizeWdl, portalsOf, proceduralWdl, WdlV1 } from './wdl'
import {
    registerWorldOnline,
    rememberCapturedWorld,
    resolveWorldRef,
    SavedWorld,
    specFromSaved,
} from './worlds-store'
import { biomeKind } from './art'
import {
    advanceChestStory,
    ChestStoryState,
    skipChestStory,
    startChestStory,
} from './faust-chest-story'
import {
    BAG_GUTTER,
    DESKTOP_BAG_BOTTOM,
    DESKTOP_BAG_LEFT,
    DESKTOP_BAG_MAX_WIDTH,
    DESKTOP_BUTTON,
    DESKTOP_STACK_BOTTOM,
    DESKTOP_STACK_LEFT,
    dialogueCanClose,
    dialogueMs,
    dialogueRect,
    trackerRect,
    sheetRect,
    movedAway,
    panelOutOfReach,
    HINT_BOTTOM,
    HINT_LEFT,
    HINT_MAX,
    HINT_MS,
    HINT_RIGHT,
    HP_HEIGHT,
    HP_HOLD_MS,
    HP_WIDTH,
    IMAGINE_DISABLED_OPACITY,
    JOYSTICK_BOTTOM,
    JOYSTICK_LEFT,
    JOYSTICK_SIZE,
    NOTE_FLASH_MS,
    NOTICE_MS,
    PHONE_ACTION_BOTTOM,
    PHONE_ACTION_LEFT,
    PHONE_BAG_BOTTOM,
    PHONE_BAG_LEFT,
    PHONE_BAG_MAX_VH,
    PHONE_BTN,
    showTalkCue,
    PHONE_CHROME_BOTTOM,
    PHONE_PLACEHOLDER,
    TOP_STRIP,
    TOUCH_MIN,
    TRACKER_HEIGHT,
    TRACKER_TOP,
} from './layout'
import { imageToTexturePixels, WorldArt } from './paint'
import { worldSeed } from './rng'
import { assetStoreBytes, formatBytes, listWorldSaves, loadWorldSave, rememberWorld, removeWorldSave, stashPendingSave, writeWorldSave } from './saves'
import AvatarCustomizer from './AvatarCustomizer'
import { Placement, practiceWorlds, WorldSpec } from './spec'
import { CombatKit, mountWorld, PlayerState, Pose, WorldEvent, WorldHandle, WorldInput, WorldStatus } from './world'
import { decorateWorld, generateWorld } from './worldgen'

const MOVE_CODES = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']

function owtestRequested(): boolean {
    if (typeof window === 'undefined') return false
    if ((window as Window & { __owtest?: boolean }).__owtest === true) return true
    return /(?:\?|&)owtest=1(?:&|$)/.test(window.location.search)
}

export default function OpenWorld(): JSX.Element {
    const canvasRef = useRef<HTMLCanvasElement>(null)
    const worldRef = useRef<WorldHandle>(null)
    const inputRef = useRef<WorldInput>({
        keyForward: 0,
        keyStrafe: 0,
        keyRun: false,
        joyX: 0,
        joyY: 0,
        jump: false,
        attack: false,
        interact: false,
        lookX: 0,
        lookY: 0,
    })
    const camPointer = useRef<number>(null)
    const lastPointer = useRef({ x: 0, y: 0 })
    const [ready, setReady] = useState(false)
    const [hint, setHint] = useState(false)
    const [dockOpen, setDockOpen] = useState(false)
    const [hpHold, setHpHold] = useState(false)
    const [noteFlash, setNoteFlash] = useState(false)
    const [session, setSession] = useState<Session>(() => ({
        spec: withCurrency(practiceWorlds()[0]),
        player: null,
        pixels: null,
        placements: null,
        art: null,
        revision: 0,
        collectedGems: [],
        openedChests: [],
        relations: null,
    }))
    const [health, setHealth] = useState(100)
    const [maxHealth, setMaxHealth] = useState(100)
    const [respawned, setRespawned] = useState(false)
    const [bag, setBag] = useState<Bag>(() => emptyBag())
    const [loadout, setLoadout] = useState<Loadout>(() => emptyLoadout())
    const [bagOpen, setBagOpen] = useState(false)
    const [bagTab, setBagTab] = useState<'bag' | 'gear'>('bag')
    const [dialogue, setDialogue] = useState<Dialogue | null>(null)
    const [interactTicks, setInteractTicks] = useState(0)
    const [biomesOpen, setBiomesOpen] = useState(false)
    const [worldOpen, setWorldOpen] = useState(false)
    const [customizerOpen, setCustomizerOpen] = useState(false)
    const [portalNote, setPortalNote] = useState('')
    const [avatarLook, setAvatarLook] = useState<AvatarLook>(() => loadLook())
    const avatarLookRef = useRef(avatarLook)
    avatarLookRef.current = avatarLook
    const [field, setField] = useState({ hostile: 0, peaceful: 0, nearby: '', radar: '', x: 0, z: 0 })
    const fieldRef = useRef(field)
    const maxHealthRef = useRef(100)
    const placeUiAt = useRef(0)
    const [gliding, setGliding] = useState(false)
    const [compass, setCompass] = useState<{ glyph: string, left: number, quest: boolean, dist: number }[]>([])
    const [compassLead, setCompassLead] = useState<{ dist: number, arrow: string } | null>(null)
    const [playingLocal, setPlayingLocal] = useState(true)
    const [toast, setToast] = useState<string | null>(null)
    const [notice, setNotice] = useState<string | null>(null)
    const [plates, setPlates] = useState<{ id: string, name: string, tag: string, x: number, y: number }[]>([])
    const [bark, setBark] = useState<{ id: string, name: string, line: string, x: number, y: number } | null>(null)
    const [banner, setBanner] = useState<string | null>(null)
    const [wallet, setWallet] = useState<Wallet>(() => emptyWallet())
    const [questRows, setQuestRows] = useState<QuestProgress[]>(() => startProgress(withCurrency(practiceWorlds()[0]).quests || []))
    const [journalOpen, setJournalOpen] = useState(false)
    const [journalTab, setJournalTab] = useState<'quests' | 'bag' | 'gear' | 'people' | 'active' | 'done'>('quests')
    const [trackerOpen, setTrackerOpen] = useState(true)
    const bagRef = useRef<Bag>(emptyBag())
    const walletRef = useRef<Wallet>(emptyWallet())
    const questRef = useRef<QuestProgress[]>(startProgress(withCurrency(practiceWorlds()[0]).quests || []))
    const talkLogRef = useRef<{ npcId: string }[]>([])
    const giveLogRef = useRef<{ npcId: string, itemId: string, n: number }[]>([])
    const gemsSinceRef = useRef<{ [id: string]: number }>({})
    const gemsTakenRef = useRef(0)
    const loadoutRef = useRef<Loadout>(emptyLoadout())
    const lastQuestProgress = useRef(0)
    const relationsRef = useRef<RelationMap | null>(null)
    const rewardedHelp = useRef<{ [id: string]: boolean }>({})
    const collectedRef = useRef<string[]>([])
    const openedChestsRef = useRef<string[]>([])
    const specRef = useRef(session.spec)
    specRef.current = session.spec
    walletRef.current = wallet
    questRef.current = questRows
    const kitRef = useRef<CombatKit>({ attack: practiceWorlds()[0].weapon.damage, defense: 0, speed: 0, maxHp: 100 })
    const pressOrigin = useRef({ x: 0, y: 0, t: 0 })
    const nearbyRef = useRef('')
    const dismissTap = useRef(false)
    const dialogueRef = useRef<Dialogue | null>(null)
    const chooseRef = useRef<(index: number) => void>(() => undefined)
    const closeForTap = useRef(false)
    const closeForFar = useRef(false)
    const closeTimer = useRef(0)
    const talkAnchor = useRef<{ x: number, z: number } | null>(null)
    const [idea, setIdea] = useState('')
    const [imagining, setImagining] = useState(false)
    const talkPrefetch = useRef<{ [id: string]: string[] }>({})
    const barkHoldUntil = useRef(0)
    const offlineNoticeShown = useRef(false)
    const aiLive = useRef(false)
    const [error, setError] = useState<string | null>(null)
    const [abilityState, setAbilityState] = useState<AbilityState>(() => emptyAbilityState())
    const [battleState, setBattleState] = useState<BattleState>(() => emptyBattle())
    const abilityRef = useRef<AbilityState>(emptyAbilityState())
    const battleRef = useRef<BattleState>(emptyBattle())
    const lastHealthRef = useRef(100)
    const victoryPaid = useRef(false)
    const lastPoseRef = useRef<{ x: number, z: number } | null>(null)
    const holdEngageRef = useRef(false)
    const holdAnchorRef = useRef<{ x: number, z: number } | null>(null)
    const talkPauseUntilRef = useRef(0)
    const [chestStory, setChestStory] = useState<ChestStoryState | null>(null)
    const chestStoryRef = useRef<ChestStoryState | null>(null)
    const interactPressAt = useRef(0)
    chestStoryRef.current = chestStory
    abilityRef.current = abilityState
    battleRef.current = battleState
    const castAbilityRef = useRef<(id: AbilityId) => void>(() => undefined)
    const battleActRef = useRef<(name: 'strike' | 'attack' | 'ranged' | 'melee' | 'magic-mode' | 'spell' | 'item' | 'guard' | 'dodge' | 'flee' | 'lock' | 'cycle', spell?: string) => void>(() => undefined)
    const lockToggleRef = useRef<() => void>(() => undefined)
    const [savesOpen, setSavesOpen] = useState(false)
    const [worldsHubOpen, setWorldsHubOpen] = useState(false)
    const [chatOpen, setChatOpen] = useState(false)
    const [chatLog, setChatLog] = useState<WorldChatEntry[]>([])
    const [currentWorld, setCurrentWorld] = useState<SavedWorld | null>(null)
    const [activeWdl, setActiveWdl] = useState<WdlV1>(() => proceduralWdl({ name: 'Meadow', biome: 'meadow' }))
    const [hostOffer, setHostOffer] = useState(false)
    const [meetPlayers, setMeetPlayers] = useState<{ id: string, name: string, isHost?: boolean, rttMs?: number }[]>([{ id: 'local', name: 'You', isHost: true, rttMs: 0 }])
    const [onboard, setOnboard] = useState<OnboardingState>(() => startOnboarding())
    const [friends, setFriends] = useState(() => {
        const list = listFriends()
        if (list.length > 0) return list
        return addFriend({ id: 'friend-nova', name: 'Nova', worldId: 'BEAH-002A', worldName: 'Harbor', online: false })
    })
    const [joinFallback, setJoinFallback] = useState<{ message: string, soloWorld: string } | null>(null)
    const spawnRef = useRef<{ x: number, z: number } | null>(null)
    const onboardRef = useRef(onboard)
    onboardRef.current = onboard

    useEffect(() => {
        if (!onboard.active) return
        const tick = window.setInterval(() => {
            const world = worldRef.current
            if (world == null) return
            const pose = world.pose()
            if (spawnRef.current == null) spawnRef.current = { x: pose.x, z: pose.z }
            const talking = dialogueRef.current != null
            const event = detectOnboardingEvent(onboardRef.current, {
                player: { x: pose.x, z: pose.z },
                spawn: spawnRef.current,
                talked: talking || talkLogRef.current.length > 0,
                dialogue: talking,
                nearby: nearbyRef.current,
                gate: worldGateSpot(),
            })
            if (event != null) setOnboard(current => advanceOnboarding(current, event))
        }, 180)
        return () => window.clearInterval(tick)
    }, [onboard.active, onboard.step])
    const netReady = useRef(false)
    const [saves, setSaves] = useState<WorldSave[]>([])
    const [storeBytes, setStoreBytes] = useState(0)
    const [saveError, setSaveError] = useState<string | null>(null)
    const request = useRef(0)
    const touch = useTouchControls()
    const viewport = useViewport()
    const catalog = catalogFrom(session.spec)
    const totals = statTotals(baseStats(session.spec.weapon.damage), loadout, catalog)
    loadoutRef.current = loadout

    useEffect(() => {
        kitRef.current.attack = totals.attack
        kitRef.current.defense = totals.defense
        kitRef.current.speed = totals.speed
        kitRef.current.maxHp = totals.hp
    }, [totals.attack, totals.defense, totals.speed, totals.hp])

    useEffect(() => {
        const canvas = canvasRef.current
        if (canvas == null) return undefined
        let alive = true
        setReady(false)
        let world: WorldHandle | null = null
        const frame = window.requestAnimationFrame(() => {
            if (!alive) return
            world = mountWorld(canvas, inputRef.current, {
            spec: session.spec,
            player: session.player,
            texturePixels: session.pixels,
            placements: session.placements,
            art: session.art,
            onReady: () => {
                if (alive) setReady(true)
            },
            kit: kitRef.current,
            collectedGems: session.collectedGems,
            openedChests: session.openedChests,
            relations: session.relations,
            owtest: owtestRequested(),
            onEvent: (event: WorldEvent): boolean => {
                if (event.type === 'gem' || (event as { type: string }).type === 'chest') {
                    const lootEvent = event as { type: string, id?: string, value?: number, loot?: string }
                    const lootId = typeof lootEvent.id === 'string' ? lootEvent.id : ''
                    const lootValue = Number(lootEvent.value) || 0
                    const chestIds = worldRef.current == null || worldRef.current.chests == null ? [] : worldRef.current.chests().map(chest => chest.id)
                    const isChest = lootEvent.type === 'chest' || chestIds.indexOf(lootId) >= 0 || lootId.indexOf('chest') >= 0 || /^c\d+$/.test(lootId)
                    if (isChest) {
                        if (lootEvent.type === 'chest') {
                            if (!chestAlreadyOpen(openedChestsRef.current, collectedRef.current, lootId)) {
                                grantChestLoot(lootId, lootValue)
                            }
                            beginChestStory(lootId, lootValue)
                            return true
                        }
                        if (chestAlreadyOpen(openedChestsRef.current, collectedRef.current, lootId)) return true
                        grantChestLoot(lootId, lootValue)
                        return true
                    }
                    if (collectedRef.current.indexOf(lootId) >= 0) return false
                    collectedRef.current = collectedRef.current.concat(lootId)
                    applyQuest({ type: 'gem', value: lootValue })
                    setToast('+' + lootValue + ' ◆')
                    chime()
                    buzz()
                    return true
                }
                if (event.type === 'pickup') {
                    const def = catalogFrom(session.spec)[event.id]
                    if (def == null) return false
                    const result = addItem(bagRef.current, def, 1)
                    if (result.added < 1) {
                        setToast('Your bag is full.')
                        return false
                    }
                    applyQuest({ type: 'pickup', itemId: event.id, n: 1 })
                    setToast('Picked up ' + def.name + '.')
                    return true
                }
                if (event.type === 'hit') {
                    applyQuest({ type: 'hit', npcId: event.npcId })
                    const worldNow = worldRef.current as WorldHandle & { npcs: WorldHandle['npcs'] }
                    const list = worldNow == null ? [] : worldNow.npcs()
                    for (let i = 0; i < list.length; i++) {
                        if (list[i].id !== event.npcId) continue
                        if (list[i].mood === 'aggro' || list[i].mood === 'provoked' || list[i].mood === 'peaceful' || list[i].mood === 'neutral') {
                            const locked = lockOn(battleRef.current, {
                                id: list[i].id,
                                name: list[i].name,
                                x: list[i].x,
                                z: list[i].z,
                                health: list[i].health,
                                mood: 'provoked',
                                hostile: true,
                                struck: true,
                            }, worldRef.current)
                            battleRef.current = locked
                            setBattleState(locked)
                        }
                        break
                    }
                    return true
                }
                if (event.type === 'down') {
                    applyQuest({ type: 'down', npcId: event.npcId })
                    return true
                }
                if (event.type === 'talk') {
                    const npc = withCastIndex(specRef.current, resolveNpc(specRef.current, event.npcId, event.name))
                    worldRef.current?.noteTalk(npc.id)
                    applyQuest({ type: 'talk', npcId: npc.id })
                    const mood = worldRef.current == null ? null : worldRef.current.relations()[npc.id]
                    const opened = startTurn(npc, Object.assign({}, talkContext(specRef.current, npc, 0, 'greeting'), questTalk(npc.id), tradeTalk(npc), {
                        disposition: mood == null ? 'neutral' : mood.disposition,
                    }))
                    setHint(false)
                    worldRef.current?.focusSpeaker(npc.id)
                    setDialogue({
                        panel: true,
                        npcId: npc.id,
                        name: npc.name,
                        line: opened.line,
                        choices: opened.choices,
                        opened: performance.now(),
                        turn: opened.turn,
                        topic: opened.topic,
                    })
                    return true
                }
                if (event.type === 'mood') {
                    setNotice(event.line)
                    return true
                }
                return false
            },
            onStatus: (status: WorldStatus) => {
                if (!alive) return
                const prevHealth = lastHealthRef.current
                if (status.health < prevHealth && aegisActive(abilityRef.current)) {
                    const lost = prevHealth - status.health
                    worldRef.current?.heal(lost)
                    const blocked = absorbAegisHit(abilityRef.current)
                    abilityRef.current = blocked.state
                    setAbilityState(blocked.state)
                    lastHealthRef.current = prevHealth
                    setHealth(prevHealth)
                } else {
                    lastHealthRef.current = status.health
                    setHealth(status.health)
                }
                const shown = fieldRef.current
                const placeOnly = status.health === lastHealthRef.current
                    && status.maxHealth === maxHealthRef.current
                    && status.hostile === shown.hostile
                    && status.peaceful === shown.peaceful
                    && status.nearby === shown.nearby
                    && status.radar === shown.radar
                    && !status.respawned
                const now = performance.now()
                if (placeOnly && now - placeUiAt.current < 280) return
                placeUiAt.current = now
                maxHealthRef.current = status.maxHealth
                fieldRef.current = {
                    hostile: status.hostile,
                    peaceful: status.peaceful,
                    nearby: status.nearby,
                    radar: status.radar,
                    x: status.x,
                    z: status.z,
                }
                setMaxHealth(status.maxHealth)
                setField(fieldRef.current)
                if (spawnRef.current == null) spawnRef.current = { x: status.x, z: status.z }
                const talking = dialogueRef.current != null
                const event = detectOnboardingEvent(onboardRef.current, {
                    player: { x: status.x, z: status.z },
                    spawn: spawnRef.current,
                    talked: talking || talkLogRef.current.length > 0,
                    dialogue: talking,
                    nearby: status.nearby,
                    gate: worldGateSpot(),
                })
                if (event != null) {
                    setOnboard(current => advanceOnboarding(current, event))
                }
                if (status.respawned) {
                    setRespawned(true)
                    window.setTimeout(() => {
                        if (alive) setRespawned(false)
                    }, 1600)
                }
            },
        })
        worldRef.current = world
        const handle = world as WorldHandle & { applyAvatarLook?: (value: unknown) => void }
        window.requestAnimationFrame(() => handle.applyAvatarLook?.(avatarLookRef.current))
        })
        return () => {
            alive = false
            window.cancelAnimationFrame(frame)
            if (world != null) world.dispose()
            worldRef.current = null
        }
        // Remount only when a new world is shown. AI details call applyLayer in place.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [session.revision])

    useEffect(() => {
        if (session.pixels != null) return undefined
        let cancel = false
        rememberWorld(session.spec)
            .then(() => assetStoreBytes())
            .then((bytes) => {
                if (!cancel) setStoreBytes(bytes)
            })
            .catch(() => undefined)
        return () => {
            cancel = true
        }
    }, [session])

    useEffect(() => {
        const selfId = Math.random().toString(36).slice(2, 10)
        onDataEvent('OpenWorld-pose', (incoming) => {
            const pose = asNetPose(incoming)
            if (pose == null || pose.id === selfId) return
            worldRef.current?.setRemote(pose)
        })
        const timer = window.setInterval(() => {
            const pose = worldRef.current?.getPose()
            if (pose == null) return
                emitDataEvent('OpenWorld-pose', { ...pose, id: selfId, look: avatarLookRef.current, avatar: avatarLookRef.current })
        }, 100)
        return () => {
            window.clearInterval(timer)
            clearDataEvent('OpenWorld-pose')
        }
    }, [])

    useEffect(() => {
        const keys: Record<string, boolean> = {}
        const input = inputRef.current
        function sync(): void {
            const forward = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0)
            const strafe = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0)
            const mag = Math.hypot(forward, strafe)
            input.keyForward = mag > 0 ? forward / mag : 0
            input.keyStrafe = mag > 0 ? strafe / mag : 0
            input.keyRun = Boolean(keys.ShiftLeft || keys.ShiftRight)
        }
        function onKeyDown(event: KeyboardEvent): void {
            const tag = (event.target as HTMLElement | null)?.tagName
            if (tag === 'INPUT' || tag === 'TEXTAREA') return
            if (event.code === 'Space' || event.code === 'Tab' || MOVE_CODES.indexOf(event.code) >= 0) event.preventDefault()
            const typing = tag === 'INPUT' || tag === 'TEXTAREA'
            const inDialogue = dialogueRef.current != null
            const inBattle = battleRef.current.mode === 'player-turn' || battleRef.current.mode === 'enemy-turn' || battleRef.current.mode === 'locked'
            const abilityId = abilityFromKey({ code: event.code, repeat: event.repeat, typing: typing, dialogue: inDialogue, tag: tag })
            if (abilityId != null) {
                castAbilityRef.current(abilityId)
                return
            }
            const battleKey = battleActionFromKey({ code: event.code, repeat: event.repeat, typing: typing, dialogue: inDialogue, tag: tag }, inBattle)
            if (battleKey === 'lock') {
                lockToggleRef.current()
                return
            }
            if (battleKey === 'flee' && inBattle) {
                battleActRef.current('flee')
                return
            }
            if (battleKey === 'strike') {
                battleActRef.current('strike')
                return
            }
            if (battleKey === 'guard') {
                battleActRef.current('guard')
                return
            }
            if (battleKey === 'dodge') {
                battleActRef.current('dodge')
                return
            }
            if (!inBattle && jumpPressed({ code: event.code, repeat: event.repeat, typing: false })) input.jump = true
            if (dialogueRef.current != null) {
                if (event.code === 'Escape' && !event.repeat) {
                    event.preventDefault()
                    const choices = dialogueRef.current.choices
                    let bye = choices.length - 1
                    for (let i = 0; i < choices.length; i++) {
                        if (choices[i].kind === 'bye') bye = i
                    }
                    chooseRef.current(bye)
                    return
                }
                if (!event.repeat && (event.code === 'Digit1' || event.code === 'Numpad1')) {
                    chooseRef.current(0)
                    return
                }
                if (!event.repeat && (event.code === 'Digit2' || event.code === 'Numpad2')) {
                    chooseRef.current(1)
                    return
                }
                if (!event.repeat && (event.code === 'Digit3' || event.code === 'Numpad3')) {
                    chooseRef.current(2)
                    return
                }
                if ((event.code === 'KeyF' || event.code === 'KeyJ') && !event.repeat) return
                if (event.code === 'KeyE' && !event.repeat) return
            }
            if (event.code === 'KeyF' && !event.repeat) input.attack = true
            if (event.code === 'KeyE' && !event.repeat) {
                if (chestStoryRef.current != null) return
                input.interact = true
            }
            if ((event.code === 'KeyI' || event.code === 'KeyB') && !event.repeat) setBagOpen(open => !open)
            if ((event.code === 'KeyJ' || event.code === 'KeyQ') && !event.repeat) {
                setJournalOpen(open => !open)
                setJournalTab('quests')
            }
            if (event.code === 'Escape' && !event.repeat) {
                if (chestStoryRef.current != null) return
                setJournalOpen(false)
                setBagOpen(false)
            }
            keys[event.code] = true
            sync()
            setHint(false)
        }
        function onKeyUp(event: KeyboardEvent): void {
            keys[event.code] = false
            if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
                battleActRef.current('guard')
            }
            sync()
        }
        function clear(): void {
            for (const code in keys) keys[code] = false
            sync()
        }
        window.addEventListener('keydown', onKeyDown, true)
        window.addEventListener('keyup', onKeyUp)
        window.addEventListener('blur', clear)
        return () => {
            window.removeEventListener('keydown', onKeyDown, true)
            window.removeEventListener('keyup', onKeyUp)
            window.removeEventListener('blur', clear)
        }
    }, [])

    useEffect(() => {
        if (!hint || touch) return () => undefined
        const timer = window.setTimeout(() => setHint(false), HINT_MS)
        return () => window.clearTimeout(timer)
    }, [hint, touch])

    useEffect(() => {
        if (toast == null) return undefined
        const timer = window.setTimeout(() => setToast(null), NOTICE_MS)
        return () => window.clearTimeout(timer)
    }, [toast])

    useEffect(() => {
        const timer = window.setInterval(() => {
            const world = worldRef.current
            if (world == null) return
            const pose = world.getPose()
            const flying = world.gliding()
            setGliding(flying)
            const targets = world.compassTargets()
            const yaw = pose.yaw
            const pips: { glyph: string, left: number, quest: boolean, dist: number }[] = []
            let lead: { dist: number, arrow: string } | null = null
            let questId = ''
            let questDist = 1e9
            for (let i = 0; i < targets.length; i++) {
                if (targets[i].kind !== 'landmark') continue
                if (targets[i].distance < questDist) {
                    questDist = targets[i].distance
                    questId = targets[i].id
                }
            }
            for (let i = 0; i < targets.length; i++) {
                const target = targets[i]
                if (target.kind !== 'landmark') continue
                if (target.distance > 92 && target.id !== questId) continue
                let rel = target.bearing - yaw
                while (rel > Math.PI) rel -= Math.PI * 2
                while (rel < -Math.PI) rel += Math.PI * 2
                const left = 50 + (rel / (Math.PI * 0.72)) * 46
                if (left < 6 || left > 94) continue
                const quest = target.id === questId
                pips.push({
                    glyph: quest ? '◆' : '●',
                    left,
                    quest,
                    dist: target.distance,
                })
                if (quest) {
                    const arrow = rel < -0.35 ? '←' : rel > 0.35 ? '→' : '↑'
                    lead = { dist: target.distance, arrow }
                }
            }
            const nextPips = pips.slice(0, 5)
            setCompass(prev => compassEqual(prev, nextPips) ? prev : nextPips)
            setCompassLead(prev => leadEqual(prev, lead) ? prev : lead)
        }, 140)
        return () => window.clearInterval(timer)
    }, [])

    useEffect(() => {
        if (notice == null) return undefined
        const timer = window.setTimeout(() => setNotice(null), NOTICE_MS)
        return () => window.clearTimeout(timer)
    }, [notice])

    useEffect(() => {
        if (banner == null) {
            setNoteFlash(false)
            return undefined
        }
        setNoteFlash(true)
        const timer = window.setTimeout(() => setNoteFlash(false), NOTE_FLASH_MS)
        return () => window.clearTimeout(timer)
    }, [banner])

    useEffect(() => {
        if (health < maxHealth || field.hostile > 0) {
            setHpHold(true)
            return undefined
        }
        const timer = window.setTimeout(() => setHpHold(false), HP_HOLD_MS)
        return () => window.clearTimeout(timer)
    }, [health, maxHealth, field.hostile])

    useEffect(() => {
        let last = performance.now()
        const timer = window.setInterval(() => {
            const now = performance.now()
            const dt = Math.min(0.1, Math.max(0.016, (now - last) / 1000))
            last = now
            const prevAbilities = abilityRef.current
            const nextAbilities = tickAbilities(prevAbilities, dt)
            abilityRef.current = nextAbilities
            if (abilityViewChanged(prevAbilities, nextAbilities)) setAbilityState(nextAbilities)
            let nextBattle = battleRef.current
            const worldNow = worldRef.current as (WorldHandle & {
                pose?: () => { x: number, z: number }
                setCombatMode?: (on: boolean, detail?: unknown) => void
            }) | null
            const pose = worldNow != null && typeof worldNow.pose === 'function' ? worldNow.pose() : null
            if (pose != null && lastPoseRef.current != null) {
                const jumped = Math.hypot(pose.x - lastPoseRef.current.x, pose.z - lastPoseRef.current.z) > 6
                if (jumped) {
                    holdEngageRef.current = true
                    holdAnchorRef.current = { x: pose.x, z: pose.z }
                } else if (holdEngageRef.current && holdAnchorRef.current != null) {
                    const walked = Math.hypot(pose.x - holdAnchorRef.current.x, pose.z - holdAnchorRef.current.z)
                    if (walked > 0.45) holdEngageRef.current = false
                }
            }
            if (pose != null) lastPoseRef.current = { x: pose.x, z: pose.z }
            if (chestStoryRef.current == null && nextBattle.mode === 'idle' && dialogueRef.current == null && holdEngageRef.current !== true) {
                nextBattle = maybeEngage(nextBattle, worldRef.current, 7.5)
            }
            const talking = dialogueRef.current != null || performance.now() < talkPauseUntilRef.current
            if (talking) worldNow?.setCombatMode?.(false)
            else if (nextBattle.aidyn != null && (nextBattle.mode === 'player-turn' || nextBattle.mode === 'enemy-turn' || nextBattle.mode === 'locked' || nextBattle.mode === 'victory' || nextBattle.mode === 'defeat')) {
                worldNow?.setCombatMode?.(true, {
                    ringCenter: nextBattle.aidyn.ringCenter,
                    ringRadius: nextBattle.aidyn.ringRadius,
                    closeCombat: nextBattle.aidyn.closeCombat,
                    targetId: nextBattle.aidyn.targetId,
                    mode: nextBattle.mode,
                    targetMode: nextBattle.aidyn.targetMode,
                    player: { x: nextBattle.aidyn.player.x, y: nextBattle.aidyn.player.y, z: nextBattle.aidyn.player.z, facing: nextBattle.aidyn.player.facing },
                    foes: nextBattle.aidyn.foes,
                })
            }
            if (nextBattle.mode === 'victory' && nextBattle.victory != null && !victoryPaid.current) {
                victoryPaid.current = true
                setWallet(current => ({ gems: current.gems + nextBattle.victory!.gems, lifetime: current.lifetime + nextBattle.victory!.gems }))
            }
            if (nextBattle.mode !== 'victory') victoryPaid.current = false
            const battleChanged = battleRef.current !== nextBattle
            battleRef.current = nextBattle
            if (battleChanged) setBattleState(nextBattle)
        }, 50)
        return () => window.clearInterval(timer)
    }, [maxHealth])

    useEffect(() => {
        const host = window as Window & {
            __openWorldBattle?: {
                abilities: () => unknown
                cast: (id: string) => unknown
                battle: () => BattleState
                engage: (target: string | { id: string, name?: string, health?: number, mood?: string }) => BattleState
                action: (name: string) => BattleState
                simulateTelegraph: () => BattleState
                triggerVictory: () => BattleState
            }
        }
        const api = {
            abilities: () => snapshotAbilities(abilityRef.current),
            cast: (id: string) => {
                castAbilityRef.current(id as AbilityId)
                return snapshotAbilities(abilityRef.current)
            },
            battle: () => battleRef.current,
            engage: (target?: string | { id?: string, name?: string, health?: number, hp?: number, mood?: string }) => {
                const world = worldRef.current
                let found: { id: string, name?: string, health?: number, mood?: string, x?: number, z?: number, hostile?: boolean, struck?: boolean } | null = null
                const raw = target == null ? null : target
                const wanted = typeof raw === 'string' ? raw : (raw != null && typeof raw.id === 'string' ? raw.id : '')
                if (wanted.length > 0) {
                    const list = world == null ? [] : world.npcs()
                    for (let i = 0; i < list.length; i++) {
                        if (list[i].id === wanted) found = list[i]
                    }
                    const wild = world as (WorldHandle & { getWildFoes?: () => { id: string, name?: string, health?: number, x?: number, z?: number }[] }) | null
                    if (found == null && wild != null && typeof wild.getWildFoes === 'function') {
                        const foes = wild.getWildFoes() || []
                        for (let i = 0; i < foes.length; i++) {
                            if (foes[i].id === wanted) found = foes[i]
                        }
                    }
                }
                if (found == null && raw != null && typeof raw === 'object') {
                    found = {
                        id: typeof raw.id === 'string' && raw.id.length > 0 ? raw.id : 'qa-foe',
                        name: raw.name || 'Foe',
                        health: raw.health != null ? raw.health : raw.hp,
                        mood: 'aggro',
                        hostile: true,
                    }
                }
                if (found == null) found = { id: wanted || 'qa-foe', name: wanted || 'Wild foe', mood: 'aggro', hostile: true, health: 36, struck: true }
                const locked = lockOn(battleRef.current, Object.assign({}, found, { mood: 'aggro', hostile: true, struck: true }), world)
                battleRef.current = locked
                setBattleState(locked)
                if (locked.aidyn != null) {
                    const hook = world as (WorldHandle & { setCombatMode?: (on: boolean, detail?: unknown) => void }) | null
                    hook?.setCombatMode?.(true, {
                        ringCenter: locked.aidyn.ringCenter,
                        ringRadius: locked.aidyn.ringRadius,
                        closeCombat: locked.aidyn.closeCombat,
                        targetId: locked.aidyn.targetId,
                    })
                }
                return locked
            },
            action: (name: string) => {
                if (name === 'strike' || name === 'attack' || name === 'ranged' || name === 'melee' || name === 'magic-mode' || name === 'spell' || name === 'item' || name === 'guard' || name === 'dodge' || name === 'flee' || name === 'lock' || name === 'cycle') {
                    battleActRef.current(name)
                }
                return battleRef.current
            },
            simulateTelegraph: () => battleRef.current,
            triggerVictory: () => {
                const next = triggerVictory(battleRef.current, battleRef.current.targetName || 'Foe')
                battleRef.current = next
                setBattleState(next)
                const world = worldRef.current as (WorldHandle & {
                    setCombatMode?: (on: boolean, detail?: unknown) => void
                    settleCombatVictory?: (ids: string[]) => void
                }) | null
                if (next.aidyn != null) {
                    world?.settleCombatVictory?.((next.aidyn.foes || []).map(foe => foe.id))
                    world?.setCombatMode?.(true, {
                        ringCenter: next.aidyn.ringCenter,
                        ringRadius: next.aidyn.ringRadius,
                        closeCombat: next.aidyn.closeCombat,
                        targetId: next.aidyn.targetId,
                        mode: 'victory',
                    })
                }
                return next
            },
        }
        host.__openWorldBattle = api
        const aidynHost = window as Window & { __openWorldAidyn?: typeof api & { train: (key: string) => BattleState, spell: (id: string) => BattleState } }
        const aidynApi = Object.assign({}, api, {
            train: (key: string) => {
                const next = battleTrain(battleRef.current, key)
                battleRef.current = next
                setBattleState(next)
                return next
            },
            spell: (id: string) => {
                battleActRef.current('spell', id)
                return battleRef.current
            },
        })
        aidynHost.__openWorldAidyn = aidynApi
        return () => {
            if (host.__openWorldBattle === api) delete host.__openWorldBattle
            if (aidynHost.__openWorldAidyn === aidynApi) delete aidynHost.__openWorldAidyn
        }
    }, [])

    dialogueRef.current = dialogue
    chooseRef.current = (index: number): void => {
        const current = dialogueRef.current
        if (current == null) return
        const shown = current.choices[index]
        if (shown != null && shown.kind === 'bye') {
            closeDialogue()
            return
        }
        const npc = withCastIndex(specRef.current, resolveNpc(specRef.current, current.npcId, current.name))
        const mood = worldRef.current == null ? null : worldRef.current.relations()[npc.id]
        const next = chooseLine(npc, Object.assign({}, talkContext(specRef.current, npc, current.turn, current.topic), questTalk(npc.id), tradeTalk(npc), {
            disposition: mood == null ? 'neutral' : mood.disposition,
        }), index)
        for (let i = 0; i < next.effects.length; i++) {
            const effect = next.effects[i]
            if (effect.type === 'accept' && effect.questId) acceptQuest(effect.questId)
            if (effect.type === 'give' && effect.questId) giveQuestItem(npc.id, effect.questId)
            if (effect.type === 'turnIn' && effect.questId) turnInQuest(effect.questId)
            if (effect.type === 'buy' && effect.itemId) buyWare(String(effect.itemId), Number(effect.price) || 0)
        }
        const apologized = next.effects.some(effect => effect.type === 'apologize')
        if (apologized) {
            const accepted = worldRef.current != null && worldRef.current.apologize(npc.id)
            if (!accepted) return
        }
        if (next.closed) {
            closeDialogue()
            return
        }
        setDialogue({
            panel: true,
            npcId: npc.id,
            name: npc.name,
            line: next.line,
            choices: next.choices,
            opened: performance.now(),
            turn: next.turn,
            topic: next.topic,
        })
    }

    function clearCloseTimer(): void {
        if (closeTimer.current === 0) return
        window.clearTimeout(closeTimer.current)
        closeTimer.current = 0
    }

    function closeDialogue(): void {
        clearCloseTimer()
        worldRef.current?.focusSpeaker(null)
        setDialogue(null)
    }

    function tryCloseDialogue(): void {
        const current = dialogueRef.current
        if (current == null) return
        if (!closeForTap.current && !closeForFar.current) return
        const elapsed = performance.now() - current.opened
        if (!dialogueCanClose(elapsed, current.line)) {
            clearCloseTimer()
            const remain = dialogueMs(current.line) - elapsed
            closeTimer.current = window.setTimeout(() => {
                closeTimer.current = 0
                tryCloseDialogue()
            }, Math.max(0, remain))
            return
        }
        closeDialogue()
    }

    useEffect(() => {
        closeForTap.current = false
        closeForFar.current = false
        clearCloseTimer()
        talkAnchor.current = null
        return () => clearCloseTimer()
    }, [dialogue])

    useEffect(() => {
        if (dialogue == null) return
        const player = worldRef.current?.getPlayerState()
        if (player == null) return
        if (talkAnchor.current == null) {
            talkAnchor.current = { x: player.x, z: player.z }
            return
        }
        const left = panelOutOfReach(
            talkAnchor.current.x,
            talkAnchor.current.z,
            player.x,
            player.z,
            field.radar,
            currentName(dialogueRef.current),
        )
        if (left && dialogue.panel === true) {
            closeDialogue()
            return
        }
        closeForFar.current = left
        if (left) tryCloseDialogue()
        else if (!closeForTap.current) clearCloseTimer()
    }, [dialogue, field.x, field.z, field.radar])

    useEffect(() => {
        worldRef.current?.setWeaponEquipped(weaponEquipped(loadout))
        const colors: { [slot: string]: string } = {}
        const slots: Slot[] = ['head', 'body', 'weapon', 'offhand', 'accessory']
        for (let i = 0; i < slots.length; i++) {
            const id = loadout[slots[i]]
            const entry = id != null ? catalog[id] : null
            const def = entry == null ? null : findDef(session.spec.itemDefs || [], entry.id)
            colors[slots[i]] = (def && def.icon && def.icon.color) || '#d7dde6'
        }
        worldRef.current?.setLoadout(loadout, colors)
    }, [loadout, ready, session.revision, catalog, session.spec.itemDefs])

    useEffect(() => {
        if (!ready) return undefined
        barkHoldUntil.current = 0
        setBark(null)
        const timer = window.setInterval(() => {
            const nextPlates = worldRef.current == null ? [] : worldRef.current.nameplates()
            setPlates(prev => platesEqual(prev, nextPlates) ? prev : nextPlates)
            if (barkHoldUntil.current === 0) barkHoldUntil.current = Date.now() + 2500
            const nextBark = dialogueRef.current != null || worldRef.current == null ? null : worldRef.current.bark()
            setBark(prev => barkEqual(prev, Date.now() < barkHoldUntil.current ? null : nextBark) ? prev : (Date.now() < barkHoldUntil.current ? null : nextBark))
        }, 100)
        return () => window.clearInterval(timer)
    }, [ready, session.revision])

    useEffect(() => {
        if (!ready || !aiLive.current) return undefined
        const timer = window.setInterval(() => {
            const world = worldRef.current
            if (world == null || !aiLive.current) return
            const pose = world.getPose()
            const people = world.npcs()
            for (let i = 0; i < people.length; i++) {
                const npc = people[i]
                if (talkPrefetch.current[npc.id] != null) continue
                if (Math.hypot(npc.x - pose.x, npc.z - pose.z) > 8) continue
                talkPrefetch.current[npc.id] = []
                void prefetchTalk({
                    npcId: npc.id,
                    name: npc.name,
                    idea: specRef.current.name,
                }).then((lines) => {
                    if (lines != null) talkPrefetch.current[npc.id] = lines
                })
            }
        }, 700)
        return () => window.clearInterval(timer)
    }, [ready, session.revision])

    useEffect(() => {
        if ((specRef.current.quests || []).length === 0) return
        if (questRef.current.length > 0) return
        const rows = startProgress(specRef.current.quests || [])
        questRef.current = rows
        setQuestRows(rows)
    }, [session.revision, ready])

    useEffect(() => {
        if (!ready) return undefined
        const timer = window.setInterval(() => {
            applyQuest({ type: 'tick' })
            if (Date.now() - lastQuestProgress.current > 8000) setTrackerOpen(false)
        }, 1000)
        return () => window.clearInterval(timer)
    }, [ready, session.revision])

    useEffect(() => {
        const hook = {
            frameTree: (): boolean => worldRef.current != null && worldRef.current.frameTree(),
            frameTalk: (id?: string): boolean => worldRef.current != null && worldRef.current.frameTalk(id),
            frameBody: (id: string): boolean => worldRef.current != null && worldRef.current.frameBody(id),
            pose: () => (worldRef.current == null ? null : worldRef.current.pose()),
            frameGem: (id?: string): boolean => worldRef.current != null && worldRef.current.frameGem(id),
            frameChest: (id?: string): boolean => worldRef.current != null && worldRef.current.frameChest(id),
            chests: () => (worldRef.current == null ? [] : worldRef.current.chests()),
            frameReport: () => worldRef.current == null ? null : worldRef.current.frameReport(),
            livingGems: (): { id: string, item: string, alive: boolean, visible: boolean }[] => (
                worldRef.current == null ? [] : worldRef.current.livingGems()
            ),
            pickups: (): { id: string, item: string, alive: boolean, visible: boolean, x?: number, z?: number }[] => (
                worldRef.current == null ? [] : worldRef.current.pickups()
            ),
            applyAvatarLook: (look: unknown): void => {
                const world = worldRef.current as (WorldHandle & { applyAvatarLook?: (value: unknown) => void }) | null
                world?.applyAvatarLook?.(look)
            },
            speechBubbles: (): { id: string, text: string, left: number, top: number, width: number, height: number }[] => {
                const world = worldRef.current as (WorldHandle & { speechBubbles?: () => { id: string, text: string, left: number, top: number, width: number, height: number }[] }) | null
                return world?.speechBubbles?.() || []
            },
            nameplateRects: (): { id: string, name: string, left: number, top: number, width: number, height: number }[] => {
                const world = worldRef.current as (WorldHandle & { nameplateRects?: () => { id: string, name: string, left: number, top: number, width: number, height: number }[] }) | null
                return world?.nameplateRects?.() || []
            },
            remoteSceneIds: (): string[] => {
                const world = worldRef.current as (WorldHandle & { remoteSceneIds?: () => string[] }) | null
                return world?.remoteSceneIds?.() || []
            },
            remotePlayers: (): { id: string, name: string }[] => {
                const world = worldRef.current as (WorldHandle & { remotePlayers?: () => { id: string, name: string }[] }) | null
                return world?.remotePlayers?.() || []
            },
            worldGate: (): { x: number, z: number } | null => {
                const world = worldRef.current as (WorldHandle & { worldGate?: () => { x: number, z: number } }) | null
                return world?.worldGate?.() || null
            },
            placeAt: (x: number, z: number): void => {
                const world = worldRef.current as (WorldHandle & { placeAt?: (x: number, z: number) => void }) | null
                world?.placeAt?.(x, z)
            },
            removeRemotePlayer: (id: string): void => {
                const world = worldRef.current as (WorldHandle & { removeRemotePlayer?: (id: string) => void }) | null
                world?.removeRemotePlayer?.(id)
                import('./world-rtc').then(mod => mod.forgetRemotePlayer(id)).catch(() => undefined)
            },
            clearRemotePlayers: (): void => {
                const world = worldRef.current as (WorldHandle & { clearRemotePlayers?: () => void }) | null
                world?.clearRemotePlayers?.()
                import('./world-rtc').then(mod => mod.forgetAllRemotePlayers()).catch(() => undefined)
            },
            upsertRemotePlayer: (player: unknown): void => {
                const world = worldRef.current as (WorldHandle & { upsertRemotePlayer?: (p: unknown) => void }) | null
                world?.upsertRemotePlayer?.(player)
            },
            gems: (): { total: number, spawns: { id: string, x: number, z: number, value: number, alive: boolean }[] } => (
                worldRef.current == null ? { total: 0, spawns: [] } : worldRef.current.gems()
            ),
            landmarks: (): { id: string, kind: string, x: number, z: number }[] => (
                worldRef.current == null ? [] : worldRef.current.landmarks()
            ),
            biome: () => (worldRef.current == null ? null : worldRef.current.biome()),
            relations: () => (worldRef.current == null ? {} : worldRef.current.relations()),
            hit: (id: string) => worldRef.current != null && worldRef.current.hit(id),
            advance: (seconds: number) => worldRef.current != null && worldRef.current.advance(seconds),
            apologize: (id: string) => worldRef.current != null && worldRef.current.apologize(id),
            nameplates: () => (worldRef.current == null ? [] : worldRef.current.nameplates()),
            tumbling: () => (worldRef.current == null ? [] : worldRef.current.tumbling()),
            fallenPose: () => (worldRef.current == null || worldRef.current.fallenPose == null ? [] : worldRef.current.fallenPose()),
            project: (x: number, z: number, lift?: number) => (
                worldRef.current == null
                    ? { x: 0, y: 0, inView: false }
                    : worldRef.current.project(x, z, lift)
            ),
            sample: (x: number, y: number) => (
                worldRef.current == null
                    ? Promise.resolve({ r: 0, g: 0, b: 0, luma: 1 })
                    : worldRef.current.sample(x, y)
            ),
            presented: (): number => (worldRef.current == null ? 0 : worldRef.current.presented()),
            seed: (): number => (worldRef.current == null ? 0 : worldRef.current.seed()),
            dialogueMin: (): number | null => {
                const node = document.querySelector('[data-game-dialogue]')
                if (node == null) return null
                const value = Number(node.getAttribute('data-dialogue-min'))
                return Number.isFinite(value) ? value : null
            },
            npcs: () => (worldRef.current == null ? [] : worldRef.current.npcs()),
            speakerScreen: () => (worldRef.current == null ? null : worldRef.current.speakerScreen()),
            frameLandmark: (id?: string): boolean => worldRef.current != null && worldRef.current.frameLandmark(id),
            talkTo: (id: string): boolean => {
                const world = worldRef.current as (WorldHandle & { setCombatMode?: (on: boolean, detail?: unknown) => void }) | null
                if (world == null) return false
                talkPauseUntilRef.current = performance.now() + 800
                world.setCombatMode?.(false)
                if (world.frameTalk(id) !== true) return false
                if (typeof world.talkNpc === 'function' && world.talkNpc(id) === true) return true
                inputRef.current.interact = true
                return true
            },
            dialogue: (): { npcId: string, line: string, choices: { label: string, kind: string }[] } | null => {
                const current = dialogueRef.current
                if (current == null || current.panel !== true) return null
                return {
                    npcId: current.npcId,
                    line: current.line,
                    choices: current.choices.map(choice => ({ label: choice.label, kind: choice.kind })),
                }
            },
            choose: (index: number): void => { chooseRef.current(index) },
            interact: (): void => {
                talkPauseUntilRef.current = performance.now() + 800
                const world = worldRef.current as (WorldHandle & { setCombatMode?: (on: boolean) => void }) | null
                world?.setCombatMode?.(false)
                // The test hook must honor every call. Button debounce stays on the tap path.
                inputRef.current.interact = true
            },
            quests: (): (QuestProgress & { title: string })[] => {
                const defs = specRef.current.quests || []
                return questRef.current.map(row => {
                    const quest = defs.filter(item => item.id === row.id)[0]
                    return Object.assign({}, row, { title: quest == null ? row.id : quest.title })
                })
            },
            accept: (id: string): void => { acceptQuest(id) },
            give: (npcId: string, itemId: string, n: number): void => {
                worldRef.current?.gift(npcId, 'liked')
                applyQuest({ type: 'give', npcId: npcId, itemId: itemId, n: n })
                const offers = offersFor(npcId, specRef.current.quests || [], questRef.current)
                if (offers.turnIn != null) turnInQuest(offers.turnIn.id)
                else {
                    const ready = questRef.current.filter(row => row.state === 'ready')[0]
                    if (ready != null) turnInQuest(ready.id)
                }
            },
            openJournal: (tab?: string): void => {
                setJournalOpen(true)
                if (tab === 'bag' || tab === 'gear' || tab === 'people' || tab === 'done' || tab === 'active' || tab === 'quests') {
                    setJournalTab(tab)
                } else setJournalTab('quests')
            },
            getPose: () => (worldRef.current == null ? null : worldRef.current.getPose()),
            aiState: () => aiState(),
            applyLayerFixture: (json: unknown): boolean => {
                if (!owtestRequested()) return false
                const merged = mergeLayer(specRef.current, json, {
                    bag: bagRef.current,
                    loadout: loadoutRef.current,
                    progress: questRef.current,
                })
                specRef.current = merged
                setSession(current => Object.assign({}, current, { spec: merged }))
                worldRef.current?.applyLayer(merged, null)
                setBanner('✨ Details added')
                return true
            },
            humans: (): number => (worldRef.current == null || worldRef.current.humans == null ? 0 : worldRef.current.humans()),
            perf: (): { calls: number, triangles: number, frame: number } => (
                worldRef.current == null || worldRef.current.perf == null
                    ? { calls: 0, triangles: 0, frame: 0 }
                    : worldRef.current.perf()
            ),
            bark: () => (worldRef.current == null || worldRef.current.bark == null ? null : worldRef.current.bark()),
            bag: (): Bag => bagRef.current,
            loadout: (): Loadout => loadoutRef.current,
            wallet: (): Wallet => walletRef.current,
            equip: (id: string): void => {
                const catalogNow = catalogFrom(specRef.current)
                const result = equip(bagRef.current, loadoutRef.current, catalogNow, id)
                if (!result.ok) return
                bagRef.current = result.bag
                setBag(result.bag)
                setLoadout(result.loadout)
                loadoutRef.current = result.loadout
                applyQuest({ type: 'equip', itemId: id })
                buzz()
            },
            unequip: (slot: Slot): void => {
                const catalogNow = catalogFrom(specRef.current)
                const result = unequip(bagRef.current, loadoutRef.current, catalogNow, slot)
                if (!result.ok) return
                bagRef.current = result.bag
                setBag(result.bag)
                setLoadout(result.loadout)
                loadoutRef.current = result.loadout
            },
        }
        const host = window as Window & { __openWorld?: typeof hook }
        host.__openWorld = hook
        import('./world-rtc').then(mod => {
            mod.exposeWorldNetHooks()
            const live = window as Window & { __openWorld?: typeof hook & { upsertRemotePlayer?: (player: unknown) => void, removeRemotePlayer?: (id: string) => void, clearRemotePlayers?: () => void } }
            if (live.__openWorld === hook) {
                live.__openWorld.upsertRemotePlayer = (player: unknown) => {
                    const world = worldRef.current as (WorldHandle & { upsertRemotePlayer?: (p: unknown) => void }) | null
                    world?.upsertRemotePlayer?.(player)
                    mod.simulateRemotePlayer(player as never)
                }
                live.__openWorld.removeRemotePlayer = (id: string) => {
                    const world = worldRef.current as (WorldHandle & { removeRemotePlayer?: (id: string) => void }) | null
                    world?.removeRemotePlayer?.(id)
                    mod.forgetRemotePlayer(id)
                }
                live.__openWorld.clearRemotePlayers = () => {
                    const world = worldRef.current as (WorldHandle & { clearRemotePlayers?: () => void }) | null
                    world?.clearRemotePlayers?.()
                    mod.forgetAllRemotePlayers()
                }
            }
        }).catch(() => undefined)
        return () => {
            if (host.__openWorld === hook) delete host.__openWorld
        }
    }, [])

    useEffect(() => {
        import('./world-rtc').then(mod => {
            mod.setWorldNetHandlers({
                onRemote: player => {
                    const handle = worldRef.current as (WorldHandle & { upsertRemotePlayer?: (p: unknown) => void }) | null
                    handle?.upsertRemotePlayer?.(player)
                    setMeetPlayers(current => {
                        if (current.some(row => row.id === player.id)) return current
                        return current.concat([{ id: player.id, name: player.name || 'Traveler', isHost: player.isHost, rttMs: 30 }])
                    })
                },
                onRemoteGone: id => {
                    const handle = worldRef.current as (WorldHandle & { removeRemotePlayer?: (id: string) => void }) | null
                    handle?.removeRemotePlayer?.(id)
                    mod.forgetRemotePlayer(id)
                    setMeetPlayers(current => current.filter(row => row.id !== id))
                },
                onOffer: () => setHostOffer(true),
                onChat: () => setChatLog(mod.getWorldNet().getState().chat),
            })
            mod.exposeWorldNetHooks()
            const poseTimer = window.setInterval(() => {
                const pose = worldRef.current == null ? null : worldRef.current.getPose()
                if (pose == null) return
                mod.publishLocalPose({
                    id: mod.getWorldNet().getState().localPeerId,
                    name: 'You',
                    x: pose.x,
                    y: pose.y,
                    z: pose.z,
                    yaw: pose.yaw,
                    anim: pose.anim,
                    look: avatarLookRef.current,
                    avatar: avatarLookRef.current,
                })
            }, 120)
            return () => window.clearInterval(poseTimer)
        }).catch(() => undefined)
    }, [])

    useEffect(() => {
        const raw = rememberCapturedWorld()
        if (raw == null || raw.length === 0) return
        const world = resolveWorldRef(raw)
        if (world == null) return
        setCurrentWorld(world)
        setActiveWdl(world.wdl)
        openPractice(specFromSaved(world))
        joinNet(world)
    }, [])

    useEffect(() => {
        const onPortal = (event: Event): void => {
            const detail = (event as CustomEvent).detail as { targetWorld?: string } | undefined
            if (detail == null || !detail.targetWorld) return
            const next = resolveWorldRef(detail.targetWorld)
            if (next == null) return
            setCurrentWorld(next)
            setActiveWdl(next.wdl)
            openPractice(specFromSaved(next))
        }
        window.addEventListener('ow-portal-enter', onPortal)
        return () => window.removeEventListener('ow-portal-enter', onPortal)
    }, [])

    useEffect(() => {
        const onGate = (event: Event): void => {
            const detail = (event as CustomEvent).detail as { name?: string, targetWorld?: string } | undefined
            setBanner('Entering ' + ((detail && detail.name) || 'World Gate'))
            setPortalNote((detail && (detail.name || detail.targetWorld)) || 'World Gate')
        }
        window.addEventListener('ow-portal-enter', onGate)
        return () => window.removeEventListener('ow-portal-enter', onGate)
    }, [])

    useEffect(() => {
        if (!ready) return
        if (currentWorld == null) return
        applyWdlToWorld(activeWdl)
    }, [ready, session.revision, currentWorld])

    useEffect(() => {
        const mode = battleState.mode
        if (mode === 'player-turn' || mode === 'enemy-turn' || mode === 'victory' || mode === 'defeat' || mode === 'locked' || mode === 'flurry') {
            setChatOpen(false)
        }
    }, [battleState.mode])

    useEffect(() => {
        if (!hostOffer) return undefined
        const timer = window.setTimeout(() => declineHostNow(), typeof (window as Window & { __owOfferMs?: number }).__owOfferMs === 'number' ? (window as Window & { __owOfferMs?: number }).__owOfferMs : 15000)
        return () => window.clearTimeout(timer)
    }, [hostOffer])

    useEffect(() => {
        document.body.classList.add('open-world-card')
        const cluster = document.querySelector<HTMLElement>('.chrome-cluster')
        if (cluster != null) {
            cluster.style.bottom = touch
                ? `calc(${PHONE_CHROME_BOTTOM}px + env(safe-area-inset-bottom))`
                : ''
            cluster.style.left = touch ? '12px' : ''
        }
        let hitStyle = document.querySelector('style[data-ow-chrome-hit]')
        if (hitStyle == null) {
            hitStyle = document.createElement('style')
            hitStyle.setAttribute('data-ow-chrome-hit', '1')
            hitStyle.textContent = '@media (max-width: 760px), (pointer: coarse) {'
                + 'body.open-world-card .chrome-cluster{padding:0;gap:0;}'
                + 'body.open-world-card .chrome-btn{min-width:44px;min-height:44px;width:44px;height:44px;}'
                + 'body.open-world-card .chrome-btn img{width:22px;height:22px;}'
                + '}'
            document.head.appendChild(hitStyle)
        }
        return () => {
            document.body.classList.remove('open-world-card')
            const node = document.querySelector<HTMLElement>('.chrome-cluster')
            if (node != null) {
                node.style.bottom = ''
                node.style.left = ''
            }
            const styleNode = document.querySelector('style[data-ow-chrome-hit]')
            if (styleNode != null && styleNode.parentNode != null) styleNode.parentNode.removeChild(styleNode)
        }
    }, [touch])

    function onPointerDown(event: React.PointerEvent<HTMLDivElement>): void {
        if (event.button !== 0) return
        if (isControl(event.target)) return
        if (chestStoryRef.current != null) return
        if (dialogueRef.current != null) {
            closeForTap.current = true
            dismissTap.current = true
            tryCloseDialogue()
            return
        }
        if (camPointer.current != null) return
        dismissTap.current = false
        camPointer.current = event.pointerId
        lastPointer.current = { x: event.clientX, y: event.clientY }
        pressOrigin.current = { x: event.clientX, y: event.clientY, t: Date.now() }
        event.currentTarget.setPointerCapture(event.pointerId)
        setHint(false)
    }

    function onPointerMove(event: React.PointerEvent<HTMLDivElement>): void {
        if (event.pointerId !== camPointer.current) return
        const dx = event.clientX - lastPointer.current.x
        const dy = event.clientY - lastPointer.current.y
        lastPointer.current = { x: event.clientX, y: event.clientY }
        inputRef.current.lookX += dx * 0.005
        inputRef.current.lookY += -dy * 0.0035
    }

    function onPointerUp(event: React.PointerEvent<HTMLDivElement>): void {
        if (dismissTap.current) {
            dismissTap.current = false
            camPointer.current = null
            return
        }
        if (event.pointerId !== camPointer.current) return
        const moved = Math.hypot(event.clientX - pressOrigin.current.x, event.clientY - pressOrigin.current.y)
        if (moved < 14 && Date.now() - pressOrigin.current.t < 450) {
            // A tap on a gem in reach used to swing. Take it instead.
            if (chestStoryRef.current != null) {
                camPointer.current = null
                return
            }
            if (nearbyRef.current.indexOf('Take ') === 0 || nearbyRef.current.indexOf('Open ') === 0) requestInteract()
            else if (dialogueRef.current == null) inputRef.current.attack = true
        }
        camPointer.current = null
    }

    function liveSnapshot(): {
        bag: Bag
        wallet: Wallet
        talkLog: { npcId: string }[]
        giveLog: { npcId: string, itemId: string, n: number }[]
        player: { x: number, z: number, yaw: number }
        landmarks: { id: string, kind: string, x: number, z: number }[]
        npcs: { id: string, name: string, x: number, z: number }[]
        relations: RelationMap
        flags: { equipped: boolean }
        loadout: Loadout
        gemsSince: { [id: string]: number }
        gemsTaken: number
        now: number
        quests: Quest[]
    } {
        const world = worldRef.current
        const pose = world == null ? { x: 0, z: 0, yaw: 0 } : world.pose()
        const worn = loadoutRef.current
        return {
            bag: bagRef.current,
            wallet: walletRef.current,
            talkLog: talkLogRef.current,
            giveLog: giveLogRef.current,
            player: pose,
            landmarks: world == null ? (specRef.current.landmarks || []) : world.landmarks(),
            npcs: world == null ? [] : world.npcs(),
            relations: world == null ? (relationsRef.current || {}) : world.relations(),
            flags: { equipped: worn.head != null || worn.body != null || worn.weapon != null || worn.offhand != null || worn.accessory != null },
            loadout: worn,
            gemsSince: gemsSinceRef.current,
            gemsTaken: gemsTakenRef.current,
            now: Date.now() / 1000,
            quests: specRef.current.quests || [],
        }
    }

    function commitQuest(result: { progress: QuestProgress[], world: { bag?: Bag, wallet?: Wallet, talkLog?: ({ npcId: string } | string)[], giveLog?: { npcId: string, itemId: string, n: number }[], gemsSince?: { [id: string]: number }, gemsTaken?: number }, effects: { type: string, [key: string]: unknown }[] }): void {
        questRef.current = result.progress
        setQuestRows(result.progress)
        if (result.world.bag != null) {
            bagRef.current = result.world.bag
            setBag(result.world.bag)
        }
        if (result.world.wallet != null) {
            walletRef.current = result.world.wallet
            setWallet(result.world.wallet)
        }
        if (result.world.talkLog != null) {
            talkLogRef.current = result.world.talkLog.map(row => typeof row === 'string' ? { npcId: row } : row)
        }
        if (result.world.giveLog != null) giveLogRef.current = result.world.giveLog
        if (result.world.gemsSince != null) gemsSinceRef.current = result.world.gemsSince
        if (result.world.gemsTaken != null) gemsTakenRef.current = result.world.gemsTaken
        const before = JSON.stringify(questRows)
        if (before !== JSON.stringify(result.progress)) {
            lastQuestProgress.current = Date.now()
            setTrackerOpen(true)
        }
        const world = worldRef.current
        for (let i = 0; i < result.effects.length; i++) {
            const effect = result.effects[i]
            if (effect.type === 'spawnPickup' && world != null) {
                const item = String(effect.item || '')
                const n = Math.max(1, Math.round(Number(effect.n) || 1))
                if (effect.hand === true) {
                    const def = catalogFrom(specRef.current)[item]
                    if (def != null) {
                        const added = addItem(bagRef.current, def, n)
                        bagRef.current = added.bag
                        setBag(added.bag)
                    }
                } else {
                    const x = Number(effect.x)
                    const z = Number(effect.z)
                    for (let k = 0; k < n; k++) world.addPickup(item, Number.isFinite(x) ? x : 2, Number.isFinite(z) ? z : 2)
                }
            }
            if (effect.type === 'spawnGem' && world != null && effect.gem != null && typeof effect.gem === 'object') {
                const gem = effect.gem as { x: number, z: number, value?: number }
                world.addGem(gem.x, gem.z, gem.value)
            }
            if (effect.type === 'escort' && world != null) world.setEscort(typeof effect.npcId === 'string' ? effect.npcId : null)
            if (effect.type === 'completed') {
                setToast('Quest done · ' + String(effect.title || ''))
                buzz()
            }
        }
        const rewardsQuest = specRef.current.quests || []
        for (let i = 0; i < result.progress.length; i++) {
            const row = result.progress[i]
            if (row.state !== 'completed' || row.rewarded !== true) continue
            if (rewardedHelp.current[row.id] === true) continue
            rewardedHelp.current[row.id] = true
            const quest = rewardsQuest.filter(item => item.id === row.id)[0]
            if (quest == null || world == null) continue
            const affinity = quest.rewards && quest.rewards.affinity ? quest.rewards.affinity : []
            for (let a = 0; a < affinity.length; a++) world.help(affinity[a].npc, affinity[a].delta, 'Quest reward.')
        }
    }

    function applyQuest(event: { type: string, id?: string, npcId?: string, itemId?: string, n?: number, value?: number, slot?: string }): void {
        const snap = liveSnapshot()
        const result = questReducer(questRef.current, event, snap)
        commitQuest(result)
    }

    function questTalk(npcId: string): {
        offerQuest?: string
        offerTitle?: string
        offerQuestB?: string
        offerTitleB?: string
        offerLine?: string
        turnInQuest?: string
        turnInTitle?: string
        giveQuest?: string
        giveItem?: string
    } {
        const offers = offersFor(npcId, specRef.current.quests || [], questRef.current)
        const catalogNow = catalogFrom(specRef.current)
        const out: {
            offerQuest?: string
            offerTitle?: string
            offerQuestB?: string
            offerTitleB?: string
            offerLine?: string
            turnInQuest?: string
            turnInTitle?: string
            giveQuest?: string
            giveItem?: string
        } = {}
        const available = (specRef.current.quests || []).filter(quest => {
            const row = questRef.current.filter(item => item.id === quest.id)[0]
            return quest.giver === npcId && row != null && (row.state === 'available' || row.state === 'abandoned')
        })
        if (available[0] != null) {
            out.offerQuest = available[0].id
            out.offerTitle = available[0].title
            out.offerLine = available[0].summary
        }
        if (available[1] != null) {
            out.offerQuestB = available[1].id
            out.offerTitleB = available[1].title
        }
        if (offers.turnIn != null) {
            out.turnInQuest = offers.turnIn.id
            out.turnInTitle = offers.turnIn.title
        }
        if (offers.give != null) {
            const have = bagRef.current.stacks.filter(stack => stack.id === offers.give!.item).reduce((sum, stack) => sum + stack.qty, 0)
            if (have >= offers.give.n) {
                out.giveQuest = offers.give.quest.id
                const entry = catalogNow[offers.give.item]
                out.giveItem = entry == null ? offers.give.item : entry.name
            }
        }
        return out
    }

    function acceptQuest(id: string): void {
        const quest = (specRef.current.quests || []).filter(item => item.id === id)[0]
        applyQuest({ type: 'accept', id: id })
        if (quest != null) setToast('Quest added · ' + quest.title)
    }

    function giveQuestItem(npcId: string, questId: string): void {
        const quest = (specRef.current.quests || []).filter(item => item.id === questId)[0]
        if (quest == null) return
        const offers = offersFor(npcId, specRef.current.quests || [], questRef.current)
        const item = offers.give != null ? offers.give.item : ''
        const n = offers.give != null ? offers.give.n : 1
        if (item.length === 0) return
        worldRef.current?.gift(npcId, 'liked')
        applyQuest({ type: 'give', npcId: npcId, itemId: item, n: n })
        const row = questRef.current.filter(itemRow => itemRow.id === questId)[0]
        if (row != null && row.state === 'ready' && quest.turnIn === npcId) turnInQuest(questId)
    }

    function turnInQuest(id: string): void {
        applyQuest({ type: 'turnIn', id: id })
    }

    function resetKit(spec: WorldSpec): void {
        const fresh = emptyBag()
        bagRef.current = fresh
        setBag(fresh)
        setLoadout(emptyLoadout())
        setBagOpen(false)
        setBagTab('bag')
        setJournalOpen(false)
        worldRef.current?.focusSpeaker(null)
        setDialogue(null)
        setBiomesOpen(false)
        setWorldOpen(false)
        fieldRef.current = { hostile: 0, peaceful: 0, nearby: '', radar: '', x: 0, z: 0 }
        setField(fieldRef.current)
        const stats = statTotals(baseStats(spec.weapon.damage), emptyLoadout(), catalogFrom(spec))
        kitRef.current.attack = stats.attack
        kitRef.current.defense = stats.defense
        kitRef.current.speed = stats.speed
        kitRef.current.maxHp = stats.hp
    }

    function showWorld(
        spec: WorldSpec,
        player: PlayerState | null,
        pixels: Uint8Array | null,
        placements: Placement[] | null,
        art: WorldArt | null,
        progress: WorldProgress | null,
    ): void {
        const kept = progress == null
            ? { wallet: emptyWallet(), collectedGems: [] as string[], relations: null as RelationMap | null, quests: null, bag: null, loadout: null }
            : progress
        walletRef.current = kept.wallet
        openedChestsRef.current = normalizeOpenedChests((kept as { openedChests?: string[] }).openedChests)
        collectedRef.current = mergeCollectedWithChests(kept.collectedGems, openedChestsRef.current)
        setWallet(kept.wallet)
        const saved = kept.quests
        const savedRows = saved == null ? null : Array.isArray(saved) ? saved : saved.progress
        const fresh = startProgress(spec.quests || [])
        const rows = savedRows != null && savedRows.length > 0 ? savedRows : fresh
        questRef.current = rows
        setQuestRows(rows)
        talkLogRef.current = saved != null && !Array.isArray(saved) && saved.talkLog ? saved.talkLog : []
        giveLogRef.current = saved != null && !Array.isArray(saved) && saved.giveLog ? saved.giveLog : []
        gemsSinceRef.current = saved != null && !Array.isArray(saved) && saved.gemsSince ? saved.gemsSince : {}
        gemsTakenRef.current = saved != null && !Array.isArray(saved) && saved.gemsTaken ? saved.gemsTaken : 0
        relationsRef.current = kept.relations
        rewardedHelp.current = {}
        for (let i = 0; i < rows.length; i++) {
            if (rows[i].rewarded === true) rewardedHelp.current[rows[i].id] = true
        }
        setHealth(player == null ? 100 : player.health)
        setMaxHealth(statTotals(baseStats(spec.weapon.damage), emptyLoadout(), catalogFrom(spec)).hp)
        setRespawned(false)
        setError(null)
        resetKit(spec)
        if (kept.bag != null) {
            bagRef.current = kept.bag
            setBag(kept.bag)
        }
        if (kept.loadout != null) {
            loadoutRef.current = kept.loadout
            setLoadout(kept.loadout)
            const stats = statTotals(baseStats(spec.weapon.damage), kept.loadout, catalogFrom(spec))
            kitRef.current.attack = stats.attack
            kitRef.current.defense = stats.defense
            kitRef.current.speed = stats.speed
            kitRef.current.maxHp = stats.hp
        }
        const savedLook = (kept as WorldProgress).avatar
        if (savedLook != null) {
            const nextLook = saveLook(normalizeAvatarLook(savedLook))
            avatarLookRef.current = nextLook
            setAvatarLook(nextLook)
        }
        setSession(current => ({
            spec,
            player,
            pixels,
            placements,
            art,
            revision: current.revision + 1,
            collectedGems: mergeCollectedWithChests(kept.collectedGems, openedChestsRef.current),
            openedChests: openedChestsRef.current.slice(),
            relations: kept.relations == null ? null : kept.relations,
        }))
    }

    function openPractice(spec: WorldSpec): void {
        setPlayingLocal(true)
        setBanner(null)
        showWorld(withCurrency(spec), null, null, null, null, null)
    }

    function applyWdlToWorld(wdl: WdlV1): void {
        const world = worldRef.current as (WorldHandle & {
            setWorldPortals?: (portals: unknown[]) => void
            setWorldAssets?: (assets: unknown[]) => void
            onPortalEnter?: (handler: (portal: { targetWorld?: string }) => void) => void
        }) | null
        if (world == null) return
        world.setWorldPortals?.(portalsOf(wdl))
        world.setWorldAssets?.(wdl.assets || [])
        worldRef.current?.applyWdl?.(wdl)
        world.onPortalEnter?.(portal => {
            const target = portal && portal.targetWorld ? portal.targetWorld : ''
            if (!target) return
            const next = resolveWorldRef(target)
            if (next == null) return
            setCurrentWorld(next)
            setActiveWdl(next.wdl)
            openPractice(specFromSaved(next))
        })
    }

    function sendChatNow(text: string): void {
        const parsed = parseChatInput(text)
        if (!parsed.ok) {
            setToast(parsed.error || 'Could not send that.')
            return
        }
        const entry: WorldChatEntry = {
            id: 'local-' + Date.now(),
            peerId: 'local',
            name: 'You',
            kind: parsed.kind || 'chat',
            text: parsed.text || text,
            emote: parsed.emote || null,
            at: Date.now(),
        }
        setChatLog(log => log.concat([entry]).slice(-30))
        worldRef.current?.setLocalSpeech?.(parsed.text || text)
        if (parsed.kind === 'emote' && parsed.emote) worldRef.current?.triggerLocalEmote?.(parsed.emote)
        const pose = worldRef.current == null ? null : worldRef.current.pose()
        const world = worldRef.current as (WorldHandle & { upsertRemotePlayer?: (player: unknown) => void }) | null
        if (parsed.kind === 'emote' && pose != null) {
            world?.upsertRemotePlayer?.({
                id: 'local-echo',
                name: 'You',
                x: pose.x + 1.4,
                z: pose.z,
                yaw: 0,
                emote: parsed.emote,
                emoteAt: Date.now(),
                chat: parsed.text,
            })
        }
        import('./world-rtc').then(mod => {
            mod.sendWorldChat(text)
            const state = mod.getWorldNet().getState()
            setChatLog(state.chat.length > 0 ? state.chat : [entry])
            setMeetPlayers([{ id: 'local', name: 'You', isHost: state.role !== 'guest', rttMs: 0 }].concat(
                (state.peers as { peerId?: string, id?: string, name?: string, isHost?: boolean, rttMs?: number }[])
                    .filter(peer => (peer.peerId || peer.id) !== state.localPeerId)
                    .map(peer => ({ id: String(peer.peerId || peer.id), name: peer.name || 'Traveler', isHost: peer.isHost, rttMs: peer.rttMs }))
            ))
        }).catch(() => undefined)
    }

    function joinNet(world: SavedWorld): void {
        import('./world-rtc').then(mod => {
            netReady.current = true
            mod.setWorldNetHandlers({
                onRemote: player => {
                    const handle = worldRef.current as (WorldHandle & { upsertRemotePlayer?: (p: unknown) => void }) | null
                    handle?.upsertRemotePlayer?.(player)
                    setMeetPlayers(current => {
                        if (current.some(row => row.id === player.id)) return current
                        return current.concat([{ id: player.id, name: player.name || 'Traveler', isHost: player.isHost, rttMs: 30 }])
                    })
                },
                onRemoteGone: id => {
                    const handle = worldRef.current as (WorldHandle & { removeRemotePlayer?: (id: string) => void }) | null
                    handle?.removeRemotePlayer?.(id)
                    mod.forgetRemotePlayer(id)
                    setMeetPlayers(current => current.filter(row => row.id !== id))
                },
                onOffer: () => setHostOffer(true),
                onChat: () => setChatLog(mod.getWorldNet().getState().chat),
            })
            mod.exposeWorldNetHooks()
            return mod.joinWorldSession(world.id, { name: world.name, biome: world.biome, seed: world.seed, code: world.code })
        }).then(state => {
            if (state == null) return
            setMeetPlayers([{ id: state.localPeerId, name: 'You', isHost: state.role === 'host' || state.role === 'solo', rttMs: 0 }])
        }).catch(() => undefined)
    }

    function acceptHostNow(): void {
        setHostOffer(false)
        const id = currentWorld == null ? 'local-world' : currentWorld.id
        import('./world-rtc').then(mod => mod.acceptHostDuty(id).then(state => {
            setHostOffer(state.pendingConfirmation === true)
        })).catch(() => undefined)
    }

    function declineHostNow(): void {
        setHostOffer(false)
        const id = currentWorld == null ? 'local-world' : currentWorld.id
        import('./world-rtc').then(mod => mod.declineHostDuty(id).then(state => {
            setHostOffer(state.pendingConfirmation === true)
        })).catch(() => undefined)
    }

    function onEquip(id: string): void {
        const result = equip(bagRef.current, loadout, catalog, id)
        if (!result.ok) return
        bagRef.current = result.bag
        setBag(result.bag)
        setLoadout(result.loadout)
        loadoutRef.current = result.loadout
        applyQuest({ type: 'equip', itemId: id })
        buzz()
    }

    function onUnequip(slot: Slot): void {
        const result = unequip(bagRef.current, loadout, catalog, slot)
        if (!result.ok) return
        bagRef.current = result.bag
        setBag(result.bag)
        setLoadout(result.loadout)
    }

    function onUse(id: string): void {
        const result = consumeItem(bagRef.current, catalog, id)
        if (!result.ok) return
        bagRef.current = result.bag
        setBag(result.bag)
        worldRef.current?.heal(result.heal)
        const entry = catalog[id]
        setToast(entry == null ? 'Used.' : 'Used ' + entry.name + '.')
    }

    function onDrop(id: string): void {
        const next = catalog[id]
        if (next == null) return
        const removed = removeItem(bagRef.current, id, 1)
        if (removed.removed < 1) return
        bagRef.current = removed.bag
        setBag(removed.bag)
        setToast('Dropped ' + next.name + '.')
    }

    function tradeTalk(npc: NpcSpec): { gems?: number, stock?: { id: string, name: string, price: number }[] } {
        if (npc.archetype !== 'trader') return {}
        const defs = specRef.current.itemDefs || []
        const stock = specRef.current.traderStock || []
        return {
            gems: walletRef.current.gems,
            stock: stock.map(row => {
                const def = findDef(defs, row.id)
                return { id: row.id, name: def == null ? row.id : def.name, price: row.price }
            }),
        }
    }

    function buyWare(id: string, price: number): void {
        const def = findDef(specRef.current.itemDefs || [], id)
        const entry = catalogFrom(specRef.current)[id]
        if (def == null || entry == null) return
        const offer = buyFromTrader(walletRef.current, bagRef.current, def, price)
        if (!offer.ok) {
            setToast('Not enough gems.')
            return
        }
        const added = addItem(bagRef.current, entry, 1)
        if (added.added < 1) {
            setToast('Your bag is full.')
            return
        }
        walletRef.current = offer.wallet
        setWallet(offer.wallet)
        bagRef.current = added.bag
        setBag(added.bag)
        setToast('Bought ' + def.name + '.')
    }

    async function onImagine(event: FormEvent): Promise<void> {
        event.preventDefault()
        const trimmed = idea.trim()
        if (trimmed.length === 0 || imagining) return
        const mine = request.current + 1
        request.current = mine
        setImagining(true)
        setError(null)
        // The seeded world is playable before the creator answers. A 403 keeps it.
        const preview = generateWorld(trimmed)
        setPlayingLocal(true)
        setBanner('Building the world…')
        offlineNoticeShown.current = false
        aiLive.current = false
        talkPrefetch.current = {}
        showWorld(preview, null, null, null, null, null)
        try {
            const result = await imagineWorld(trimmed)
            if (mine !== request.current) return
            const pixels = result.art != null && result.art.ground
                ? await imageToTexturePixels(result.art.ground)
                : null
            if (mine !== request.current) return
            const detailed = result.source === 'ai' || result.source === 'ai-cached'
            if (detailed) {
                const merged = mergeLayer(preview, result.layer != null ? result.layer : result.world, {
                    bag: bagRef.current,
                    loadout: loadoutRef.current,
                    progress: questRef.current,
                })
                specRef.current = merged
                setSession(current => Object.assign({}, current, {
                    spec: merged,
                    pixels: pixels,
                    art: result.art,
                }))
                worldRef.current?.applyLayer(merged, pixels)
                setPlayingLocal(false)
                setBanner('✨ Details added')
                setToast(null)
                aiLive.current = true
            } else {
                setPlayingLocal(true)
                const line = result.notice != null && result.notice.length > 0
                    ? result.notice
                    : 'Practice world. The creator is offline.'
                if (!offlineNoticeShown.current) {
                    setBanner(line)
                    offlineNoticeShown.current = true
                }
                setToast(null)
            }
            setIdea('')
        } catch (err) {
            if (mine !== request.current) return
            const message = err instanceof Error && err.message.length > 0
                ? err.message
                : 'The creator could not finish that world. Try again.'
            setError(message)
        } finally {
            if (mine === request.current) setImagining(false)
        }
    }

    async function refreshSaves(): Promise<void> {
        const [next, bytes] = await Promise.all([listWorldSaves(), assetStoreBytes()])
        setSaves(next)
        setStoreBytes(bytes)
    }

    async function toggleSaves(): Promise<void> {
        const next = !savesOpen
        setSavesOpen(next)
        if (!next) return
        try {
            await refreshSaves()
            setSaveError(null)
        } catch (err) {
            setSaveError('This browser blocked local saves.')
        }
    }

    async function onSave(): Promise<void> {
        const player = worldRef.current?.getPlayerState()
        if (player == null) return
        const progress = {
                wallet: walletRef.current,
                collectedGems: mergeCollectedWithChests(collectedRef.current, openedChestsRef.current),
                openedChests: openedChestsRef.current.slice(),
                relations: worldRef.current == null ? null : worldRef.current.relations(),
                bag: bagRef.current,
                loadout: loadoutRef.current,
                avatar: avatarLookRef.current,
                quests: {
                    progress: questRef.current,
                    talkLog: talkLogRef.current,
                    giveLog: giveLogRef.current,
                    gemsSince: gemsSinceRef.current,
                    gemsTaken: gemsTakenRef.current,
                },
            }
        stashPendingSave(session.spec, player, progress)
        try {
            await writeWorldSave(session.spec, player, progress)
            await refreshSaves()
            setSavesOpen(true)
            setSaveError(null)
            setToast('Saved on this device.')
        } catch (err) {
            setSavesOpen(true)
            setSaveError('This browser blocked local saves.')
        }
    }

    async function onLoad(save: WorldSave): Promise<void> {
        try {
            const loaded = await loadWorldSave(save)
            setBanner(null)
            setToast(loaded.spec.name)
            showWorld(withCurrency(loaded.spec), loaded.player, loaded.pixels, loaded.placements, null, loaded.progress)
            setSavesOpen(false)
            setSaveError(null)
        } catch (err) {
            const message = err instanceof Error && err.message.length > 0
                ? err.message
                : 'That save could not be opened.'
            setSaveError(message)
        }
    }

    async function onDelete(id: string): Promise<void> {
        await removeWorldSave(id)
        await refreshSaves()
    }

    function requestAttack(): void {
        if (dialogueRef.current != null) return
        if (battleRef.current.mode === 'player-turn' || battleRef.current.mode === 'locked') {
            runBattleAction('attack')
            return
        }
        if (battleRef.current.mode === 'enemy-turn' || battleRef.current.mode === 'victory' || battleRef.current.mode === 'defeat') {
            return
        }
        inputRef.current.attack = true
    }

    function castAbilityNow(id: AbilityId): void {
        if (dialogueRef.current != null) return
        const world = worldRef.current as (WorldHandle & {
            applyImpulse?: (x: number, y: number, z: number) => void
            triggerAbilityFx?: (name: string) => void
            hitNearby?: (radius: number, damage: number, knockback: number) => void
            scanPulse?: (radius: number) => unknown
        }) | null
        const result = castAbility(abilityRef.current, id, world, { input: inputRef.current, attack: totals.attack })
        if (!result.ok) return
        abilityRef.current = result.state
        setAbilityState(result.state)
        if (id === 'spin' && (battleRef.current.mode === 'locked' || battleRef.current.mode === 'flurry')) {
            const spun = battleAct(battleRef.current, { type: 'attack', roll: 0.1 }, world)
            battleRef.current = spun
            setBattleState(spun)
        }
        chime()
        buzz()
    }

    function toggleLock(): void {
        const world = worldRef.current
        if (battleRef.current.mode === 'player-turn' || battleRef.current.mode === 'enemy-turn' || battleRef.current.mode === 'locked') {
            const next = battleFlee(battleRef.current, world)
            battleRef.current = next
            setBattleState(next)
            return
        }
        const target = nearestHostile(world, 12)
        if (target == null) return
        const locked = lockOn(battleRef.current, target, world)
        battleRef.current = locked
        setBattleState(locked)
    }

    function runBattleAction(name: 'strike' | 'attack' | 'ranged' | 'melee' | 'magic-mode' | 'spell' | 'item' | 'guard' | 'dodge' | 'flee' | 'lock' | 'cycle', spell?: string): void {
        if (name === 'cycle') {
            const next = cycleTarget(battleRef.current)
            battleRef.current = next
            setBattleState(next)
            worldRef.current && (worldRef.current as WorldHandle & { setBattleFocus?: (id: string | null) => void }).setBattleFocus?.(next.targetId)
            return
        }
        if (name === 'ranged' || name === 'melee' || name === 'magic-mode') {
            const mode = name === 'ranged' ? 'ranged' : name === 'magic-mode' ? 'magic' : 'melee'
            const next = selectTarget(battleRef.current, battleRef.current.targetId || '', mode)
            battleRef.current = next
            setBattleState(next)
            worldRef.current && (worldRef.current as WorldHandle & { setBattleFocus?: (id: string | null) => void }).setBattleFocus?.(next.targetId)
            return
        }
        const world = worldRef.current
        if (name === 'lock') {
            toggleLock()
            return
        }
        if (name === 'flee') {
            const next = battleFlee(battleRef.current, world)
            battleRef.current = next
            setBattleState(next)
            return
        }
        if (name === 'guard' || name === 'dodge') {
            const next = battleAct(battleRef.current, { type: 'guard' }, world)
            battleRef.current = next
            setBattleState(next)
            return
        }
        if (name === 'spell') {
            const aimed = selectTarget(battleRef.current, battleRef.current.targetId || '', 'magic')
            const next = battleAct(aimed, { type: 'spell', spell: spell || 'fireball', roll: 0.1 }, world)
            battleRef.current = next
            setBattleState(next)
            return
        }
        if (name === 'item') {
            const potion = countPotion()
            const next = battleAct(battleRef.current, { type: 'item', item: potion }, world)
            battleRef.current = next
            setBattleState(next)
            return
        }
        const next = battleAct(battleRef.current, { type: 'attack', roll: 0.1 }, world)
        battleRef.current = next
        setBattleState(next)
    }

    function countPotion(): string {
        const stacks = bagRef.current.stacks
        for (let i = 0; i < stacks.length; i++) {
            if (stacks[i].id === 'healing-potion' || stacks[i].id === 'stamina-tonic') return stacks[i].id
        }
        return 'healing-potion'
    }

    function grantChestLoot(lootId: string, lootValue: number): void {
        openedChestsRef.current = openedChestsRef.current.concat(lootId)
        collectedRef.current = mergeCollectedWithChests(collectedRef.current, openedChestsRef.current)
        const loot = chestReward(lootId)
        const gems = lootValue > 0 ? lootValue : loot.gems
        applyQuest({ type: 'gem', value: gems })
        const potion = {
            id: loot.item,
            name: loot.itemName,
            kind: 'item' as const,
            stack: 8,
            stats: { attack: 0, defense: 0, speed: 0, hp: loot.item === 'healing-potion' ? 16 : 0 },
        }
        const put = addItem(bagRef.current, potion, 1)
        if (put.added > 0) {
            bagRef.current = put.bag
            setBag(put.bag)
        }
        setToast('Chest opened · +' + gems + ' ◆ + ' + loot.itemName)
        chime()
        buzz()
    }

    function beginChestStory(lootId: string, lootValue: number): void {
        const loot = chestReward(lootId)
        const gems = lootValue > 0 ? lootValue : loot.gems
        const spec = specRef.current
        const seed = typeof spec.seed === 'number' ? spec.seed : 0
        const story = startChestStory(lootId, biomeKind(spec), seed, {
            gems,
            item: loot.item,
            itemName: loot.itemName,
        })
        chestStoryRef.current = story
        setChestStory(story)
        worldRef.current?.setPaused(true)
        setHint(false)
    }

    function closeChestStory(): void {
        chestStoryRef.current = null
        setChestStory(null)
        worldRef.current?.setPaused(false)
    }

    function advanceStory(choiceIndex?: number): void {
        const current = chestStoryRef.current
        if (current == null) return
        if (current.kind === 'loot') {
            closeChestStory()
            return
        }
        const next = advanceChestStory(current, choiceIndex)
        chestStoryRef.current = next
        setChestStory(next)
    }

    function skipStory(): void {
        const current = chestStoryRef.current
        if (current == null) return
        const next = skipChestStory(current)
        chestStoryRef.current = next
        setChestStory(next)
    }

    function requestInteract(): void {
        const now = Date.now()
        if (now - interactPressAt.current < 280) return
        interactPressAt.current = now
        setInteractTicks(n => n + 1)
        if (chestStoryRef.current != null) return
        const nearby = nearbyRef.current
        if (nearby.indexOf('Open ') === 0 && worldRef.current != null && typeof worldRef.current.openChest === 'function') {
            if (worldRef.current.openChest()) return
        }
        inputRef.current.interact = true
    }

    castAbilityRef.current = castAbilityNow
    battleActRef.current = runBattleAction
    lockToggleRef.current = toggleLock

    nearbyRef.current = field.nearby
    const bagCount = bagTotal(bag)
    const interactLabel = field.nearby.indexOf('Open ') === 0 ? 'Open' : field.nearby.indexOf('Take ') === 0 ? 'Take' : 'Talk'
    const showTalkButton = showTalkCue(dialogue != null, interactLabel)
    const inCombat = battleState.mode === 'player-turn' || battleState.mode === 'enemy-turn' || battleState.mode === 'victory' || battleState.mode === 'defeat' || battleState.mode === 'locked' || battleState.mode === 'flurry'
    const showNearby = !inCombat && field.nearby !== '' && showTalkCue(dialogue != null, field.nearby)
    const hpVisible = hpHold || health < maxHealth || field.hostile > 0
    const whisper = toast != null
        ? { kind: 'toast' as const, text: toast }
        : notice != null
            ? { kind: 'notice' as const, text: notice }
            : respawned
                        ? { kind: 'toast' as const, text: 'You respawned. Everyone calms down.' }
                        : null
    const questCount = questRows.filter(row => row.state === 'active' || row.state === 'ready' || row.state === 'available').length
    const bannerText = banner == null ? '' : banner.toLowerCase()
    const showOffline = playingLocal
        || bannerText.indexOf('offline') >= 0
        || bannerText.indexOf('credits') >= 0
        || bannerText.indexOf('no server') >= 0

    return <Root data-weapon-equipped={weaponEquipped(loadout) ? '1' : '0'} data-interact-ticks={interactTicks} data-gem-count={wallet.gems} data-bag-count={bagCount}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onContextMenu={(event) => event.preventDefault()}
    >
        <Canvas ref={canvasRef} />
        {portalNote !== '' && <div data-portal-transition style={{ position: 'absolute', left: 12, top: 96, zIndex: 9, padding: '8px 12px', borderRadius: 12, background: 'rgba(18,22,26,0.82)', color: '#f7f1e4', fontWeight: 800 }}>Entering {portalNote}</div>}
        {!ready && <Loading>Opening {session.spec.name}…</Loading>}
        <Hud data-control="hud">
            <SrOnly data-place={session.spec.name}>{session.spec.name}</SrOnly>
            <TopStrip data-top-strip>
                <CornerPill data-game-ui>
                    <IconBtn
                        type="button"
                        data-control="world"
                        data-world-menu-toggle
                        aria-label="World menu"
                        aria-expanded={worldOpen}
                        title="World"
                        onPointerDown={stopHud}
                        onClick={() => { setCustomizerOpen(false); setWorldOpen(open => !open) }}
                    >☰</IconBtn>
                </CornerPill>
                <CornerPill data-game-ui>
                    <WalletChip data-wallet>
                        <span aria-hidden="true">◆</span>
                        {' ' + wallet.gems}
                    </WalletChip>
                    <IconBtn
                        type="button"
                        data-control="bag"
                        aria-label="Bag"
                        title="Bag"
                        onPointerDown={stopHud}
                        onClick={() => setBagOpen(open => !open)}
                    >
                        <BagIcon />
                        {bagCount > 0 && <DotBadge>{bagCount}</DotBadge>}
                    </IconBtn>
                    <IconBtn
                        type="button"
                        data-control="quests"
                        aria-label="Quests"
                        title="Quests"
                        onPointerDown={stopHud}
                        onClick={() => { setJournalOpen(true); setJournalTab(touch ? 'active' : 'quests') }}
                    >
                        <QuestIcon />
                        {questCount > 0 && <DotBadge>{questCount}</DotBadge>}
                    </IconBtn>
                </CornerPill>
                {compass.length > 0 && <CompassStrip data-compass aria-hidden="true">
                    {touch && compassLead != null
                        ? <CompassLead>{compassLead.arrow + ' ' + Math.round(compassLead.dist) + ' m'}</CompassLead>
                        : compass.map((pip, index) => (
                            <CompassPip key={index} $quest={pip.quest} style={{ left: pip.left + '%' }}>{pip.glyph}</CompassPip>
                        ))}
                </CompassStrip>}
            </TopStrip>
            {worldOpen && <WorldDrawer data-control="world-menu" data-game-ui>
                <Prompt onSubmit={onImagine}>
                    <PromptInput
                        aria-label="What world do you imagine?"
                        placeholder={PHONE_PLACEHOLDER}
                        value={idea}
                        maxLength={400}
                        disabled={imagining}
                        autoComplete="off"
                        enterKeyHint="done"
                        onChange={event => setIdea(event.target.value)}
                        onPointerDown={stopHud}
                    />
                    <PromptButton type="submit" data-control="imagine" disabled={imagining || idea.trim().length === 0}>
                        {imagining ? 'Imagining…' : 'Imagine'}
                    </PromptButton>
                </Prompt>
                <Practice data-control="biomes">
                    {practiceWorlds().concat([generateWorld('beach'), generateWorld('ember')]).map(world => (
                        <Chip
                            key={world.name}
                            type="button"
                            data-biome={world.name}
                            onPointerDown={stopHud}
                            onClick={() => { setBiomesOpen(false); setWorldOpen(false); openPractice(world) }}
                        >
                            {world.name}
                        </Chip>
                    ))}
                </Practice>
                <PlaceLine data-control="place">{session.spec.name}</PlaceLine>
                <DrawerRow>
                    <Chip type="button" data-control="save" onPointerDown={stopHud} onClick={onSave} disabled={!ready}>Save</Chip>
                    <Chip type="button" data-control="saves" onPointerDown={stopHud} onClick={toggleSaves}>Saves</Chip>
                </DrawerRow>
                {showOffline &&
                    <OfflineLine data-offline-indicator>
                        <OfflineDot />
                        Offline
                    </OfflineLine>}
                {(banner != null || error != null) && <DrawerNote data-game-note>{banner != null ? banner : error}</DrawerNote>}
                <Chip
                    type="button"
                    data-worlds-hub-toggle
                    data-control="worlds"
                    onPointerDown={stopHud}
                    onClick={() => { setWorldOpen(false); setWorldsHubOpen(true) }}
                    style={{ minHeight: 44, minWidth: 44 }}
                >Worlds</Chip>
                <Chip
                    type="button"
                    data-avatar-customizer-toggle
                    data-control="look"
                    onPointerDown={stopHud}
                    onClick={() => { setWorldOpen(false); setCustomizerOpen(true) }}
                    style={{ minHeight: 44, minWidth: 44 }}
                >Look</Chip>
                {savesOpen && <SaveList
                    saves={saves}
                    bytes={storeBytes}
                    error={saveError}
                    onLoad={onLoad}
                    onDelete={onDelete}
                />}
            </WorldDrawer>}
            {!worldOpen && savesOpen && <SaveList
                saves={saves}
                bytes={storeBytes}
                error={saveError}
                onLoad={onLoad}
                onDelete={onDelete}
            />}
            <SrOnly data-game-hp={health} data-game-max-hp={maxHealth}>
                {'Health ' + health + ' of ' + maxHealth}
            </SrOnly>
            {hpVisible && <HealthRow>
                <HealthTrack aria-label={`Health ${health}`}>
                    <HealthFill
                        $tone={health / Math.max(1, maxHealth) > 0.5 ? 'ok' : health / Math.max(1, maxHealth) > 0.25 ? 'mid' : 'low'}
                        style={{ width: `${Math.max(0, Math.round(health / Math.max(1, maxHealth) * 100))}%` }}
                    />
                </HealthTrack>
            </HealthRow>}
            <SrOnly
                data-game-mood
                data-game-attack={totals.attack}
                data-game-defense={totals.defense}
                data-game-speed={totals.speed}
                data-game-hostile={field.hostile}
                data-game-peaceful={field.peaceful}
                data-game-radar={field.radar}
            >
                {field.hostile === 0 ? 'Peaceful' : 'Hostile ' + field.hostile}
                {' · ATK ' + totals.attack + ' · DEF ' + totals.defense + ' · SPD ' + totals.speed}
            </SrOnly>
            {whisper != null && <Whisper
                data-game-ui
                data-game-toast={whisper.kind === 'toast' && toast != null ? '' : undefined}
                data-game-notice={whisper.kind === 'notice' ? '' : undefined}
            >{whisper.text}</Whisper>}
            {toast != null && !(whisper != null && whisper.kind === 'toast' && whisper.text === toast) && <HiddenNote data-game-toast>{toast}</HiddenNote>}
            {notice != null && !(whisper != null && whisper.kind === 'notice') && <HiddenNote data-game-notice>{notice}</HiddenNote>}
            {(banner != null || error != null) && !worldOpen && <HiddenNote data-game-note>{banner != null ? banner : error}</HiddenNote>}
            {plates.map(plate => (
                <NameTag
                    key={plate.id}
                    data-npc-tag={plate.id}
                    data-disposition={plate.tag}
                    style={{ left: plate.x, top: Math.max(100, plate.y) }}
                >
                    {plate.name + ' · ' + plate.tag}
                </NameTag>
            ))}
            {bark != null && dialogue == null && !worldOpen && <BarkBubble
                data-ambient-bark={bark.id}
                style={{ left: bark.x, top: Math.max(100, bark.y + 44) }}
            >
                {bark.line}
            </BarkBubble>}
            {dialogue != null && dialogue.panel !== true && <Speech
                data-game-dialogue
                data-game-ui
                data-dialogue-min={dialogueMs(dialogue.line)}
                data-dialogue-opened={dialogue.opened}
            >
                <SpeechName>{dialogue.name}</SpeechName>
                <SpeechLine data-dialogue-line>{dialogue.line}</SpeechLine>
            </Speech>}
            {showNearby && !worldOpen && chestStory == null && <Nearby
                type="button"
                data-game-ui
                data-game-nearby
                data-control="nearby"
                $open={field.nearby.indexOf('Open ') === 0}
                aria-label={field.nearby}
                onPointerDown={(event) => {
                    event.stopPropagation()
                    event.preventDefault()
                    requestInteract()
                }}
                onPointerUp={(event) => {
                    event.stopPropagation()
                    requestInteract()
                }}
                onClick={(event) => {
                    event.stopPropagation()
                    requestInteract()
                }}
            >{field.nearby}</Nearby>}
            {gliding && <GlideBadge data-glide aria-hidden="true">⌃</GlideBadge>}
            {!inCombat && worldOpen && <WorldChat
                open={chatOpen}
                onToggle={() => setChatOpen(open => !open)}
                messages={chatLog}
                players={meetPlayers}
                worldId={currentWorld == null ? '' : currentWorld.id}
                worldName={currentWorld == null ? session.spec.name : currentWorld.name}
                onSend={text => { sendChatNow(text) }}
            />}
            {onboard.active && !inCombat && !worldsHubOpen && !worldOpen && !bagOpen && !journalOpen && <OnboardCard
                data-onboarding
                data-game-ui
                data-onboarding-step={onboard.step || 'move'}
            >
                <OnboardText>{(currentStep(onboard) || { label: '1. Move' }).label}</OnboardText>
                <OnboardSkip
                    type="button"
                    data-onboarding-next
                    onPointerDown={stopHud}
                    onClick={() => setOnboard(current => advanceOnboarding(current, { type: current.step === 'gate' ? 'done' : 'next' }))}
                >{onboard.step === 'gate' ? 'Done' : 'Next'}</OnboardSkip>
                {onboard.step === 'gate' && <OnboardSkip
                    type="button"
                    data-onboarding-done
                    onPointerDown={stopHud}
                    onClick={() => setOnboard(current => advanceOnboarding(current, { type: 'done' }))}
                >Done</OnboardSkip>}
                <OnboardSkip
                    type="button"
                    data-onboarding-skip
                    onPointerDown={stopHud}
                    onClick={() => setOnboard(current => skipOnboarding(current))}
                >Skip</OnboardSkip>
            </OnboardCard>}
            {!inCombat && !worldsHubOpen && <FriendsDock data-friends-list data-game-ui>
                {friends.map(friend => (
                    <FriendRow key={friend.id} data-friend={friend.id}>
                        <span>{friend.name}</span>
                        <span data-friend-status>{friend.online ? 'online' : 'offline'}</span>
                        <OnboardSkip
                            type="button"
                            data-join-friend={friend.id}
                            onPointerDown={stopHud}
                            onClick={() => {
                                const plan = joinFriendPlan({ friend: { id: friend.id, name: friend.name, worldCode: friend.worldId, online: friend.online }, reachable: false, signaling: false })
                                if (plan.mode === 'join' && friend.worldId) {
                                    const world = resolveWorldRef(friend.worldId)
                                    if (world != null) {
                                        setCurrentWorld(world)
                                        setActiveWdl(world.wdl)
                                        openPractice(specFromSaved(world))
                                    }
                                    return
                                }
                                setJoinFallback({ message: plan.message || 'Online worlds coming soon', soloWorld: plan.soloWorld || friend.worldId })
                            }}
                        >Join</OnboardSkip>
                    </FriendRow>
                ))}
                {joinFallback != null && <>
                    <div data-join-friend-offline>{joinFallback.message}</div>
                    <OnboardSkip
                        type="button"
                        data-join-friend-solo
                        onPointerDown={stopHud}
                        onClick={() => {
                            const world = resolveWorldRef(joinFallback.soloWorld || 'BEAH-002A')
                            if (world == null) return
                            setCurrentWorld(world)
                            setActiveWdl(world.wdl)
                            openPractice(specFromSaved(world))
                            applyWdlToWorld(world.wdl)
                            setJoinFallback(null)
                        }}
                    >Play solo</OnboardSkip>
                </>}
            </FriendsDock>}
        </Hud>
        <WorldsHubModal
            open={worldsHubOpen}
            current={currentWorld}
            players={meetPlayers}
            wdl={activeWdl}
            onClose={() => setWorldsHubOpen(false)}
            onPlay={(world, spec) => {
                setCurrentWorld(world)
                setActiveWdl(world.wdl)
                openPractice(spec)
                applyWdlToWorld(world.wdl)
                setWorldsHubOpen(false)
                registerWorldOnline(world)
                joinNet(world)
            }}
            onJoinRef={(ref) => {
                const world = resolveWorldRef(ref)
                if (world == null) return
                setCurrentWorld(world)
                setActiveWdl(world.wdl)
                openPractice(specFromSaved(world))
                applyWdlToWorld(world.wdl)
                setWorldsHubOpen(false)
                joinNet(world)
            }}
            onWdl={(wdl) => {
                const clean = normalizeWdl(wdl)
                setActiveWdl(clean)
                applyWdlToWorld(clean)
            }}
            onEmote={(text) => sendChatNow(text)}
            onAsset={(asset) => {
                const next = normalizeWdl(Object.assign({}, activeWdl, { assets: activeWdl.assets.concat([asset]) }))
                setActiveWdl(next)
                applyWdlToWorld(next)
            }}
            onCustomize={() => {
                setWorldsHubOpen(false)
                setCustomizerOpen(true)
            }}
        />
        {ready && <span hidden data-avatar-preview={JSON.stringify(avatarLook)} />}
        {ready && customizerOpen && !inCombat && dialogue == null && <AvatarCustomizer
            look={avatarLook}
            onChange={(look) => {
                const next = saveLook(look)
                avatarLookRef.current = next
                setAvatarLook(next)
                const world = worldRef.current as (WorldHandle & { applyAvatarLook?: (value: unknown) => void }) | null
                world?.applyAvatarLook?.(next)
            }}
            onClose={() => setCustomizerOpen(false)}
        />}
        {hostOffer && <HostPrompt data-host-migration-prompt data-game-ui role="dialog" aria-label="Become the new host?">
            <HostText>The world host left. You have the fastest connection — become the new host?</HostText>
            <HostRow>
                <HostBtn type="button" data-control="host-accept" data-host-migration-accept onPointerDown={stopHud} onClick={() => { acceptHostNow() }}>Accept</HostBtn>
                <HostBtn type="button" data-control="host-decline" data-host-migration-decline onPointerDown={stopHud} onClick={() => { declineHostNow() }}>Decline</HostBtn>
            </HostRow>
        </HostPrompt>}
        {!inCombat && !bagOpen && !journalOpen && !worldOpen && dialogue == null && <QuestTracker
            quests={session.spec.quests || []}
            rows={questRows}
            snapshot={liveSnapshot()}
            open={trackerOpen}
            touch={touch}
            viewport={viewport}
            onboarding={onboard}
            gems={worldRef.current == null ? [] : worldRef.current.gems().spawns}
            onOpen={() => { setJournalOpen(true); setJournalTab(touch ? 'active' : 'quests') }}
        />}
        {journalOpen && <QuestLog
            quests={session.spec.quests || []}
            rows={questRows}
            bag={bag}
            loadout={loadout}
            catalog={catalog}
            people={worldRef.current == null ? [] : worldRef.current.npcs()}
            relations={worldRef.current == null ? {} : worldRef.current.relations()}
            tab={journalTab}
            touch={touch}
            viewport={viewport}
            onTab={setJournalTab}
            onClose={() => setJournalOpen(false)}
            onTrack={(id) => {
                const next = questRef.current.map(row => Object.assign({}, row, { tracked: row.id === id }))
                questRef.current = next
                setQuestRows(next)
            }}
            onEquip={onEquip}
            onUnequip={onUnequip}
            onUse={onUse}
            onDrop={onDrop}
            wallet={wallet}
            totals={totals}
            base={baseStats(session.spec.weapon.damage)}
            itemDefs={session.spec.itemDefs || []}
        />}
        {bagOpen && <BagPanel
            bag={bag}
            loadout={loadout}
            catalog={catalog}
            wallet={wallet}
            totals={totals}
            base={baseStats(session.spec.weapon.damage)}
            itemDefs={session.spec.itemDefs || []}
            tab={bagTab}
            onTab={setBagTab}
            onEquip={onEquip}
            onUnequip={onUnequip}
            onUse={onUse}
            onDrop={onDrop}
            onClose={() => setBagOpen(false)}
        />}
        {dialogue != null && dialogue.panel === true && <DialoguePanel
            data-dialogue-panel
            data-game-dialogue
            data-game-ui
            data-control="dialogue"
            data-speaker={dialogue.name}
            data-dialogue-min={dialogueMs(dialogue.line)}
            data-dialogue-opened={dialogue.opened}
            style={panelStyle(dialogueRect(viewport.width, viewport.height, touch), viewport.height)}
            role="dialog"
            aria-label={'Talking with ' + dialogue.name}
        >
            <SpeechName>{dialogue.name}</SpeechName>
            <SpeechLine data-dialogue-line>{dialogue.line}</SpeechLine>
            <ChoiceGrid>
                {dialogue.choices.map((choice, index) =>
                    <ChoiceButton
                        key={choice.kind + '-' + index}
                        type="button"
                        data-control="dialogue-choice"
                        data-dialogue-choice={index}
                        data-choice-kind={choice.kind}
                        $bye={choice.kind === 'bye'}
                        $quest={choice.kind === 'accept' || choice.kind === 'give' || choice.kind === 'turnIn'}
                        onPointerDown={(event) => {
                            event.stopPropagation()
                            event.preventDefault()
                            chooseRef.current(index)
                        }}
                    >
                        {choice.label}
                    </ChoiceButton>
                )}
            </ChoiceGrid>
        </DialoguePanel>}
        {!touch && hint && dialogue == null && <Hint data-game-ui data-game-hint>WASD move · Shift run · Space jump · F attack · E interact · I bag</Hint>}
        {touch && <Joystick input={inputRef.current} />}
        <BattleOverlay
            touch={touch}
            abilities={abilityState}
            battle={battleState}
            showLock={field.hostile > 0}
            onCast={castAbilityNow}
            onAction={runBattleAction}
            onTrain={(key) => {
                const next = battleTrain(battleRef.current, key)
                battleRef.current = next
                setBattleState(next)
            }}
            onDismissVictory={() => {
                const next = dismissVictory(battleRef.current, worldRef.current)
                battleRef.current = next
                setBattleState(next)
                holdEngageRef.current = true
                const pose = worldRef.current != null && typeof worldRef.current.pose === 'function' ? worldRef.current.pose() : null
                if (pose != null) holdAnchorRef.current = { x: pose.x, z: pose.z }
            }}
        />
        <ActionStack $touch={touch} $spread={touch || dockOpen || field.nearby !== ''} data-control="actions" data-game-ui style={chestStory != null || inCombat ? { visibility: 'hidden' } : undefined}>
            {touch ? <>
                <RoundButton label="Attack" control="attack" icon="attack" dim={dialogue != null} onPress={requestAttack} />
                <RoundButton label={interactLabel} control="interact" icon="talk" hidden={!showTalkButton || chestStory != null} onPress={requestInteract} />
                <JumpButton input={inputRef.current} />
            </> : <>
                <DockBtn label="Help" hint="?" control="help" title="WASD · E · F" onPress={() => { setDockOpen(open => !open); setHint(true) }} />
                <DockBtn label="Attack" hint="F" control="attack" dim={dialogue != null} hidden={!dockOpen} onPress={requestAttack} />
                <DockBtn label={interactLabel} hint="E" control="interact" hidden={chestStory != null || (!showTalkButton && field.nearby === '') || (!dockOpen && field.nearby === '')} onPress={requestInteract} />
                <DockBtn label="Bag" hint="B" control="bag-dock" hidden={!dockOpen} onPress={() => setBagOpen(open => !open)} />
                <DockBtn label="Quests" hint="Q" control="quests-desktop" hidden={!dockOpen} onPress={() => { setJournalOpen(true); setJournalTab('quests') }} />
            </>}
        </ActionStack>
        {chestStory != null && <ChestStoryOverlay
            story={chestStory}
            touch={touch}
            onChoice={(index) => advanceStory(index)}
            onContinue={() => advanceStory()}
            onSkip={() => skipStory()}
            onClose={() => closeChestStory()}
        />}
    </Root>
}

function platesEqual(
    prev: { id: string, name: string, tag: string, x: number, y: number }[],
    next: { id: string, name: string, tag: string, x: number, y: number }[],
): boolean {
    if (prev.length !== next.length) return false
    for (let i = 0; i < prev.length; i++) {
        if (prev[i].id !== next[i].id || prev[i].tag !== next[i].tag) return false
        if (Math.round(prev[i].x) !== Math.round(next[i].x) || Math.round(prev[i].y) !== Math.round(next[i].y)) return false
    }
    return true
}

function barkEqual(
    prev: { id: string, name: string, line: string, x: number, y: number } | null,
    next: { id: string, name: string, line: string, x: number, y: number } | null,
): boolean {
    if (prev == null || next == null) return prev == next
    return prev.id === next.id && prev.line === next.line
        && Math.round(prev.x) === Math.round(next.x) && Math.round(prev.y) === Math.round(next.y)
}

function compassEqual(
    prev: { glyph: string, left: number, quest: boolean, dist: number }[],
    next: { glyph: string, left: number, quest: boolean, dist: number }[],
): boolean {
    if (prev.length !== next.length) return false
    for (let i = 0; i < prev.length; i++) {
        if (prev[i].glyph !== next[i].glyph || prev[i].quest !== next[i].quest) return false
        if (Math.round(prev[i].left) !== Math.round(next[i].left)) return false
    }
    return true
}

function leadEqual(
    prev: { dist: number, arrow: string } | null,
    next: { dist: number, arrow: string } | null,
): boolean {
    if (prev == null || next == null) return prev == next
    return prev.arrow === next.arrow && Math.round(prev.dist) === Math.round(next.dist)
}

function abilityViewChanged(prev: AbilityState, next: AbilityState): boolean {
    if (Math.round(prev.stamina) !== Math.round(next.stamina)) return true
    if (prev.aegisHits !== next.aegisHits || (prev.aegisLeft > 0) !== (next.aegisLeft > 0)) return true
    if (prev.pulseText !== next.pulseText || (prev.pulseLeft > 0) !== (next.pulseLeft > 0)) return true
    if (prev.lastCast !== next.lastCast) return true
    const ids: AbilityId[] = ['gale', 'spin', 'aegis', 'pulse']
    for (let i = 0; i < ids.length; i++) {
        if (Math.ceil(prev.cds[ids[i]]) !== Math.ceil(next.cds[ids[i]])) return true
    }
    return false
}

type DialogueChoice = { label: string, kind: string, ref: string }

type Dialogue = {
    panel: boolean
    npcId: string
    name: string
    line: string
    choices: DialogueChoice[]
    opened: number
    turn: number
    topic: string
}

type Session = {
    spec: WorldSpec
    player: PlayerState | null
    pixels: Uint8Array | null
    placements: Placement[] | null
    art: WorldArt | null
    revision: number
    collectedGems: string[]
    openedChests: string[]
    relations: RelationMap | null
}

function useViewport(): { width: number, height: number } {
    const [size, setSize] = useState(() => ({
        width: typeof window === 'undefined' ? 390 : window.innerWidth,
        height: typeof window === 'undefined' ? 844 : window.innerHeight,
    }))
    useEffect(() => {
        const update = (): void => setSize({ width: window.innerWidth, height: window.innerHeight })
        update()
        window.addEventListener('resize', update)
        return () => window.removeEventListener('resize', update)
    }, [])
    return size
}

function panelStyle(rect: { left: number, bottom: number, width: number, height: number }, viewportHeight: number): {
    left: number
    bottom: number
    width: number
    maxHeight: number
} {
    return {
        left: rect.left,
        bottom: rect.bottom,
        width: rect.width,
        maxHeight: Math.min(rect.height, Math.round(viewportHeight * 0.38)),
    }
}

function currentName(dialogue: Dialogue | null): string {
    return dialogue == null ? '' : dialogue.name
}

function withCastIndex(spec: WorldSpec, npc: NpcSpec): NpcSpec {
    const list = spec.npcs == null ? [] : spec.npcs
    let index = 0
    for (let i = 0; i < list.length; i++) {
        if (list[i].id === npc.id) {
            index = i
            break
        }
    }
    return Object.assign({}, npc, { index: index })
}

function resolveNpc(spec: WorldSpec, npcId: string, name: string): NpcSpec {
    const list = spec.npcs == null ? [] : spec.npcs
    for (let i = 0; i < list.length; i++) {
        if (list[i].id === npcId || list[i].name === name) return list[i]
    }
    return fallbackNpc(name, npcId)
}

function fallbackNpc(name: string, npcId: string): NpcSpec {
    const id = npcId.length > 0 ? npcId : 'npc-friend'
    return {
        id: id,
        name: name.length > 0 ? name : 'Friend',
        archetype: 'wanderer',
        role: 'Traveler',
        traits: ['kind', 'shy'],
        voice: { register: 'plain', catchphrase: 'The grove keeps us.' },
        goals: ['Walk the path'],
        likes: [],
        dislikes: [],
        schedule: [],
        home: 'lm-grove',
        relationships: [],
        temperament: 'calm',
        fight: 'chase',
        look: { model: 'procedural', tint: '#6ea2e0', accessory: 'none', scale: 1 },
        stats: { health: 18, speed: 1.5, damage: 5 },
        inventory: [],
        questHooks: [],
        barks: ['The day is quiet.'],
        affinity: 0,
    }
}

function talkContext(spec: WorldSpec, npc: NpcSpec, turn: number, topic: string): {
    seed: number
    turn: number
    topic: string
    playerTitle: string
    landmark: string
    friend: string
    item: string
    itemPlural: string
    n: string
    catchphrase: string
    pet: string
    victim: string
} {
    const catchphrase = npc.voice.catchphrase
    return {
        seed: typeof spec.seed === 'number' ? spec.seed : worldSeed(spec.name),
        turn: turn,
        topic: topic,
        playerTitle: 'traveler',
        landmark: landmarkLabel(spec, npc.home),
        friend: friendLabel(spec, npc),
        item: 'berries',
        itemPlural: 'berries',
        n: 'three',
        catchphrase: catchphrase != null && catchphrase.length > 0 ? catchphrase : 'The grove keeps us.',
        pet: 'the lamb',
        victim: 'someone',
    }
}

function landmarkLabel(spec: WorldSpec, home: string): string {
    const marks = spec.landmarks == null ? [] : spec.landmarks
    for (let i = 0; i < marks.length; i++) {
        if (marks[i].id !== home) continue
        const words = marks[i].name.split(/\s+/).filter(word => word.length > 0).slice(0, 2)
        if (words.length > 0) return words.join(' ')
    }
    return 'grove'
}

function friendLabel(spec: WorldSpec, npc: NpcSpec): string {
    const rel = npc.relationships.length > 0 ? npc.relationships[0] : null
    if (rel == null) return 'Bram'
    const list = spec.npcs == null ? [] : spec.npcs
    for (let i = 0; i < list.length; i++) {
        if (list[i].id === rel.npcId) return list[i].name
    }
    return 'Bram'
}

function withCurrency(spec: WorldSpec): WorldSpec {
    if (spec.gems != null && spec.gems.length >= 8
        && spec.landmarks != null && spec.landmarks.length >= 2
        && spec.npcs != null && spec.npcs.length >= 4
        && spec.quests != null && spec.quests.length >= 3) return spec
    const seed = typeof spec.seed === 'number' ? spec.seed : worldSeed(spec.name)
    return decorateWorld(spec, seed)
}

function stopHud(event: React.PointerEvent): void {
    event.stopPropagation()
}

function soundMuted(): boolean {
    try {
        const stored = window.localStorage.getItem('feedbackVolume')
        if (stored == null) return false
        return Number(stored) <= 0
    } catch (err) {
        return false
    }
}

function prefersReducedMotion(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
    try {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches
    } catch (err) {
        return false
    }
}

function chime(): void {
    if (soundMuted()) return
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (Ctx == null) return
    try {
        const ctx = new Ctx()
        const now = ctx.currentTime
        const gain = ctx.createGain()
        const peak = prefersReducedMotion() ? 0.03 : 0.06
        gain.gain.setValueAtTime(0.0001, now)
        gain.gain.exponentialRampToValueAtTime(peak, now + 0.02)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28)
        gain.connect(ctx.destination)
        const first = ctx.createOscillator()
        first.type = 'sine'
        first.frequency.value = 784
        first.connect(gain)
        first.start(now)
        first.stop(now + 0.16)
        const second = ctx.createOscillator()
        second.type = 'triangle'
        second.frequency.value = 1174
        second.connect(gain)
        second.start(now + 0.07)
        second.stop(now + 0.28)
        second.onended = () => { void ctx.close() }
    } catch (err) {
        return
    }
}

function buzz(): void {
    try {
        if (Capacitor.isNativePlatform()) {
            void Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined)
            return
        }
    } catch (err) {
        // Native haptics are optional.
    }
    try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(12)
    } catch (err) {
        return
    }
}

function QuestTracker({
    quests,
    rows,
    snapshot,
    open,
    touch,
    viewport,
    onboarding,
    gems,
    onOpen,
}: {
    quests: Quest[]
    rows: QuestProgress[]
    snapshot: import('./quests').GameSnapshot
    open: boolean
    touch: boolean
    viewport: { width: number, height: number }
    onboarding: OnboardingState
    gems: { id: string, x: number, z: number, alive: boolean }[]
    onOpen: () => void
}): JSX.Element | null {
    const tracked = rows.filter(row => row.tracked && (row.state === 'active' || row.state === 'ready' || row.state === 'available'))[0]
        || rows.filter(row => row.state === 'active' || row.state === 'ready' || row.state === 'available')[0]
    const quest = tracked == null ? null : quests.filter(item => item.id === tracked.id)[0]
    const lines = quest == null || tracked == null ? [] : trackerRows(quest, tracked)
    const hint = quest == null || tracked == null ? '' : hintFor(quest, tracked, snapshot as never)
    const rect = trackerRect(viewport.width, touch, viewport.height)
    const line = lines[0]
    const progress = line != null && line.need > 1 ? line.progress : ''
    const people = snapshot.npcs || []
    const giverNpc = quest == null ? null : people.filter(npc => npc.id === quest.giver)[0]
    const giver = quest == null ? '' : (giverNpc != null && giverNpc.name ? giverNpc.name : quest.title)
    const whisper = quest == null ? '' : ('→ ' + (progress.length > 0 ? progress : giver) + (hint.length > 0 ? ' · ' + hint : ''))
    const goal = selectGoalRibbon({
        onboarding: onboarding,
        quest: quest == null ? null : { id: quest.id, title: quest.title, line: whisper, progress: progress, hint: hint },
        gems: gems,
        player: snapshot.player,
        gate: worldGateSpot(),
    })
    if (!goal.visible) return null
    return <TrackerBox
        type="button"
        data-quest-tracker
        data-goal-ribbon
        data-goal-kind={goal.kind}
        data-objective-cue
        data-control="quest-tracker"
        data-game-ui
        data-quest-id={quest == null ? '' : quest.id}
        onPointerDown={stopHud}
        onClick={onOpen}
        title={goal.text}
        style={{ left: rect.left, top: rect.top, maxWidth: rect.width }}
    >
        <TrackerTitle data-goal-text>{goal.text}</TrackerTitle>
        {line != null && <HiddenNote data-quest-progress={line.progress}>{line.progress}</HiddenNote>}
    </TrackerBox>
}

function QuestLog({
    quests,
    rows,
    bag,
    loadout,
    catalog,
    people,
    relations,
    tab,
    touch,
    viewport,
    onTab,
    onClose,
    onTrack,
    onEquip,
    onUnequip,
    onUse,
    onDrop,
    wallet,
    totals,
    base,
    itemDefs,
}: {
    quests: Quest[]
    rows: QuestProgress[]
    bag: Bag
    loadout: Loadout
    catalog: Record<string, CatalogEntry>
    people: { id: string, name: string }[]
    relations: RelationMap
    tab: string
    touch: boolean
    viewport: { width: number, height: number }
    onTab: (tab: 'quests' | 'bag' | 'gear' | 'people' | 'active' | 'done') => void
    onClose: () => void
    onTrack: (id: string) => void
    onEquip: (id: string) => void
    onUnequip: (slot: Slot) => void
    onUse: (id: string) => void
    onDrop: (id: string) => void
    wallet: Wallet
    totals: { attack: number, defense: number, speed: number, hp: number }
    base: { attack: number, defense: number, speed: number, hp: number }
    itemDefs: ItemDef[]
}): JSX.Element {
    const rect = sheetRect(viewport.width, viewport.height, touch)
    const doneCount = rows.filter(row => row.state === 'completed').length
    const tabs = touch
        ? [{ id: 'active', label: 'Active' }, { id: 'done', label: 'Done ' + doneCount }, { id: 'bag', label: 'Bag' }, { id: 'gear', label: 'Gear' }]
        : [{ id: 'quests', label: 'Quests' }, { id: 'bag', label: 'Bag' }, { id: 'gear', label: 'Gear' }, { id: 'people', label: 'People' }]
    const showDone = tab === 'done'
    const showActive = tab === 'active' || tab === 'quests'
    return <LogSheet
        data-quest-log
        data-control="quest-log"
        data-game-ui
        style={{ left: rect.left, bottom: rect.bottom, width: rect.width, maxHeight: rect.height }}
    >
        <SheetPin data-sheet-pin>
            <BagHead>
                <StoreSize>{touch ? 'Quest log' : 'Journal'}</StoreSize>
                <Chip type="button" data-control="quest-log-close" onPointerDown={stopHud} onClick={onClose} style={{ minHeight: TOUCH_MIN, minWidth: TOUCH_MIN }}>Close</Chip>
            </BagHead>
            <TabRow>
                {tabs.map(item => (
                    <Chip
                        key={item.id}
                        type="button"
                        data-control={'journal-' + item.id}
                        data-journal-tab={item.id}
                        onPointerDown={stopHud}
                        onClick={() => onTab(item.id as 'quests')}
                        style={{ minHeight: TOUCH_MIN, minWidth: TOUCH_MIN }}
                    >
                        {item.label}
                    </Chip>
                ))}
            </TabRow>
        </SheetPin>
        <SheetBody data-sheet-body>
        {(showActive || showDone) && rows.map(row => {
            const quest = quests.filter(item => item.id === row.id)[0]
            if (quest == null) return null
            if (showDone && row.state !== 'completed') return null
            if (showActive && touch && row.state === 'completed') return null
            return <SaveRow key={row.id} data-quest-row={row.id} data-quest-state={row.state}>
                <SaveName>
                    {quest.title}
                    <Bonus>{row.state}</Bonus>
                </SaveName>
                {row.state !== 'completed' && <Chip type="button" data-control="track-quest" onPointerDown={stopHud} onClick={() => onTrack(row.id)} style={{ minHeight: TOUCH_MIN }}>Track</Chip>}
            </SaveRow>
        })}
        {(tab === 'bag' || tab === 'gear') && <GearBagBody
            bag={bag}
            loadout={loadout}
            catalog={catalog}
            wallet={wallet}
            totals={totals}
            base={base}
            itemDefs={itemDefs}
            tab={tab === 'gear' ? 'gear' : 'bag'}
            onEquip={onEquip}
            onUnequip={onUnequip}
            onUse={onUse}
            onDrop={onDrop}
        />}
        {tab === 'people' && people.map(person => (
            <SaveRow key={person.id}>
                <SaveName>{person.name}{relations[person.id] ? ' · ' + relations[person.id].disposition : ''}</SaveName>
            </SaveRow>
        ))}
        {showDone && doneCount === 0 && <Note>No finished quests yet.</Note>}
        </SheetBody>
    </LogSheet>
}

function bagTotal(bag: Bag): number {
    let total = 0
    for (let i = 0; i < bag.stacks.length; i++) total += bag.stacks[i].qty
    return total
}

function Joystick({ input }: { input: WorldInput }): JSX.Element {
    const baseRef = useRef<HTMLDivElement>(null)
    const knobRef = useRef<HTMLDivElement>(null)
    const pointerId = useRef<number>(null)
    const max = 26

    function place(event: React.PointerEvent): void {
        const rect = baseRef.current?.getBoundingClientRect()
        if (rect == null) return
        let x = event.clientX - (rect.left + rect.width / 2)
        let y = event.clientY - (rect.top + rect.height / 2)
        const dist = Math.hypot(x, y)
        if (dist > max) {
            x = x / dist * max
            y = y / dist * max
        }
        input.joyX = x / max
        input.joyY = -y / max
        if (knobRef.current != null) knobRef.current.style.transform = `translate(${x}px, ${y}px)`
    }

    function end(event: React.PointerEvent): void {
        if (event.pointerId !== pointerId.current) return
        pointerId.current = null
        input.joyX = 0
        input.joyY = 0
        if (knobRef.current != null) knobRef.current.style.transform = 'translate(0px, 0px)'
    }

    return <Stick
        data-game-ui
        data-control="joystick"
        ref={baseRef}
        onPointerDown={(event) => {
            event.stopPropagation()
            pointerId.current = event.pointerId
            event.currentTarget.setPointerCapture(event.pointerId)
            place(event)
        }}
        onPointerMove={(event) => {
            if (event.pointerId !== pointerId.current) return
            event.stopPropagation()
            place(event)
        }}
        onPointerUp={end}
        onPointerCancel={end}
    >
        <Knob ref={knobRef} />
    </Stick>
}

function RoundButton({
    label,
    control,
    icon,
    hidden,
    dim,
    onPress,
}: {
    label: string
    control: string
    icon?: 'attack' | 'talk'
    hidden?: boolean
    dim?: boolean
    onPress: () => void
}): JSX.Element {
    const concealed = hidden === true
    const lastPress = React.useRef(0)
    function fire(event: React.SyntheticEvent): void {
        event.stopPropagation()
        const now = Date.now()
        if (now - lastPress.current < 280) return
        lastPress.current = now
        onPress()
    }
    return <Round
        type="button"
        data-game-ui
        data-control={control}
        data-talk-pill={label === 'Talk' ? '1' : '0'}
        aria-label={label}
        title={label}
        aria-hidden={concealed}
        $hidden={concealed}
        $dim={dim === true}
        tabIndex={concealed ? -1 : 0}
        onPointerDown={(event) => {
            event.preventDefault()
            fire(event)
        }}
        onPointerUp={fire}
        onClick={fire}
    >
        {icon === 'attack' ? <SwordIcon /> : icon === 'talk' ? <HandIcon /> : label}
    </Round>
}

function DockBtn({
    label,
    hint,
    control,
    hidden,
    dim,
    title,
    onPress,
}: {
    label: string
    hint: string
    control: string
    hidden?: boolean
    dim?: boolean
    title?: string
    onPress: () => void
}): JSX.Element {
    const concealed = hidden === true
    const lastPress = React.useRef(0)
    function fire(event: React.SyntheticEvent): void {
        event.stopPropagation()
        const now = Date.now()
        if (now - lastPress.current < 280) return
        lastPress.current = now
        onPress()
    }
    return <Dock
        type="button"
        data-control={control}
        aria-label={label}
        title={title || (label + ' [' + hint + ']')}
        aria-hidden={concealed}
        $hidden={concealed}
        $dim={dim === true}
        tabIndex={concealed ? -1 : 0}
        onPointerDown={(event) => {
            event.preventDefault()
            fire(event)
        }}
        onPointerUp={fire}
        onClick={fire}
    >
        <DockKey>{hint}</DockKey>
    </Dock>
}

const SLOT_LABEL: Record<Slot, string> = {
    head: 'Head',
    body: 'Body',
    weapon: 'Weapon',
    offhand: 'Offhand',
    accessory: 'Accessory',
}

function defOf(itemDefs: ItemDef[], entry: CatalogEntry | null | undefined): ItemDef | null {
    if (entry == null) return null
    return findDef(itemDefs, entry.id)
}

function deltaText(value: number): string {
    if (value > 0) return '+' + value
    return String(value)
}

function GearBagBody({
    bag,
    loadout,
    catalog,
    wallet,
    totals,
    base,
    itemDefs,
    tab,
    onEquip,
    onUnequip,
    onUse,
    onDrop,
}: {
    bag: Bag
    loadout: Loadout
    catalog: Record<string, CatalogEntry>
    wallet: Wallet
    totals: { attack: number, defense: number, speed: number, hp: number }
    base: { attack: number, defense: number, speed: number, hp: number }
    itemDefs: ItemDef[]
    tab: 'bag' | 'gear'
    onEquip: (id: string) => void
    onUnequip: (slot: Slot) => void
    onUse: (id: string) => void
    onDrop: (id: string) => void
}): JSX.Element {
    const [picked, setPicked] = useState<string | null>(null)
    const slots = Object.keys(SLOT_LABEL) as Slot[]
    const wornIds: { [id: string]: true } = {}
    for (let i = 0; i < slots.length; i++) {
        const worn = loadout[slots[i]]
        if (typeof worn === 'string' && worn.length > 0) wornIds[worn] = true
    }
    const bagStacks = bag.stacks.filter(stack => wornIds[stack.id] !== true)
    const selected = picked != null ? catalog[picked] : null
    const selectedDef = defOf(itemDefs, selected)
    const wornId = selected != null && selected.slot != null ? loadout[selected.slot] : null
    const worn = wornId != null ? catalog[wornId] : null
    return <>
        <Stats data-bag-wallet>
            {'◆ ' + wallet.gems + ' · ' + bagTotal(bag)}
        </Stats>
        {tab === 'bag' && <>
            <ItemGrid data-bag-grid>
                {bagStacks.map((stack, index) => {
                    const entry = catalog[stack.id]
                    if (entry == null) return null
                    const def = defOf(itemDefs, entry)
                    const rarity = (def && def.rarity) || entry.rarity || 'common'
                    return <ItemCell
                        key={stack.id + '-' + index}
                        type="button"
                        data-control="bag-item"
                        data-item-id={entry.id}
                        data-rarity={rarity}
                        onPointerDown={stopHud}
                        onClick={() => setPicked(entry.id)}
                        style={{ borderColor: RARITY_COLOR[rarity as keyof typeof RARITY_COLOR] || RARITY_COLOR.common, minHeight: TOUCH_MIN, minWidth: TOUCH_MIN }}
                    >
                        <ItemIcon spec={(def && def.icon) || entry.icon || { shape: 'berry', color: '#6ea2e0' }} size={32} />
                        <CellName>{entry.name}{stack.qty > 1 ? ' ×' + stack.qty : ''}</CellName>
                    </ItemCell>
                })}
            </ItemGrid>
            {bagStacks.length === 0 && <Note>Nothing in the bag yet. Take what is lying in the grass.</Note>}
            {bagStacks.map((stack, index) => {
                const entry = catalog[stack.id]
                if (entry == null || entry.kind !== 'equipable') return null
                return <Chip
                    key={'eq-' + stack.id + '-' + index}
                    type="button"
                    data-control="equip"
                    data-item-id={entry.id}
                    data-game-ui
                    onPointerDown={stopHud}
                    onClick={() => onEquip(entry.id)}
                    style={{ minHeight: TOUCH_MIN, minWidth: TOUCH_MIN }}
                >
                    {'Equip ' + entry.name}
                </Chip>
            })}
            {selected != null && <DetailRow data-item-detail={selected.id}>
                <SaveName>
                    {selected.name}
                    {gearBonus(selected) !== '' && <Bonus data-stat-bonus={gearBonus(selected)}>{gearBonus(selected)}</Bonus>}
                </SaveName>
                <ActionButtons>
                    {selected.kind === 'equipable' && <Chip type="button" data-control="equip" data-item-id={selected.id} data-game-ui onPointerDown={stopHud} onClick={() => onEquip(selected.id)} style={{ minHeight: TOUCH_MIN, minWidth: TOUCH_MIN }}>Equip</Chip>}
                    {selected.kind === 'item' && (selected.stats.hp > 0) && <Chip type="button" data-control="use" data-item-id={selected.id} data-game-ui onPointerDown={stopHud} onClick={() => onUse(selected.id)} style={{ minHeight: TOUCH_MIN, minWidth: TOUCH_MIN }}>Use</Chip>}
                    <Chip type="button" data-control="drop" data-item-id={selected.id} onPointerDown={stopHud} onClick={() => onDrop(selected.id)} style={{ minHeight: TOUCH_MIN, minWidth: TOUCH_MIN }}>Drop</Chip>
                </ActionButtons>
            </DetailRow>}
        </>}
        {tab === 'gear' && <>
            <PaperDoll data-paper-doll>
                {slots.map(slot => {
                    const id = loadout[slot]
                    const entry = id != null ? catalog[id] : null
                    const def = defOf(itemDefs, entry)
                    const rarity = (def && def.rarity) || (entry && entry.rarity) || 'common'
                    return <DollSlot
                        key={slot}
                        data-gear-slot={slot}
                        data-equipped={id == null ? '0' : '1'}
                        onPointerDown={stopHud}
                        onClick={() => { if (id != null) setPicked(id) }}
                        style={{ borderColor: RARITY_COLOR[rarity as keyof typeof RARITY_COLOR] || RARITY_COLOR.common, minHeight: TOUCH_MIN }}
                    >
                        <CellName>{SLOT_LABEL[slot]}</CellName>
                        {entry != null && <ItemIcon spec={(def && def.icon) || entry.icon || { shape: 'band', color: '#6ea2e0' }} size={28} />}
                        <CellName>{entry == null ? 'Empty' : entry.name}</CellName>
                        {id != null && <Chip
                            type="button"
                            data-control="unequip"
                            data-slot={slot}
                            onPointerDown={stopHud}
                            onClick={(event) => {
                                event.stopPropagation()
                                onUnequip(slot)
                            }}
                            style={{ minHeight: TOUCH_MIN, minWidth: TOUCH_MIN }}
                        >Unequip</Chip>}
                    </DollSlot>
                })}
            </PaperDoll>
            <TotalsRow data-gear-totals>
                <span data-gear-mood>Ready</span>
                <span data-gear-delta="attack">{'ATK ' + totals.attack + ' (' + deltaText(totals.attack - base.attack) + ')'}</span>
                <span data-gear-delta="defense">{'DEF ' + totals.defense + ' (' + deltaText(totals.defense - base.defense) + ')'}</span>
                <span data-gear-delta="speed">{'SPD ' + totals.speed + ' (' + deltaText(totals.speed - base.speed) + ')'}</span>
                <span data-gear-delta="hp">{'HP ' + totals.hp + ' (' + deltaText(totals.hp - base.hp) + ')'}</span>
            </TotalsRow>
            <ItemGrid data-gear-bag>
                {bagStacks.map((stack, index) => {
                    const entry = catalog[stack.id]
                    if (entry == null || entry.kind !== 'equipable') return null
                    const def = defOf(itemDefs, entry)
                    const rarity = (def && def.rarity) || entry.rarity || 'common'
                    return <ItemCell
                        key={stack.id + '-' + index}
                        type="button"
                        data-control="gear-item"
                        data-item-id={entry.id}
                        data-rarity={rarity}
                        onPointerDown={stopHud}
                        onClick={() => setPicked(entry.id)}
                        style={{ borderColor: RARITY_COLOR[rarity as keyof typeof RARITY_COLOR] || RARITY_COLOR.common, minHeight: TOUCH_MIN }}
                    >
                        <ItemIcon spec={(def && def.icon) || entry.icon || { shape: 'sword', color: '#d7dde6' }} size={32} />
                        <CellName>{entry.name}</CellName>
                    </ItemCell>
                })}
            </ItemGrid>
            {selected != null && selected.kind === 'equipable' && <CompareCard data-compare-card>
                <SaveName>{selected.name} · {(selectedDef && selectedDef.rarity) || selected.rarity || 'common'}</SaveName>
                <CellName>
                    {'Budget ' + budgetPoints((selectedDef && selectedDef.mods) || selected.stats) + ' · '}
                    {'ATK ' + deltaText(selected.stats.attack - (worn == null ? 0 : worn.stats.attack))}
                    {' · DEF ' + deltaText(selected.stats.defense - (worn == null ? 0 : worn.stats.defense))}
                    {' · SPD ' + deltaText(selected.stats.speed - (worn == null ? 0 : worn.stats.speed))}
                    {' · HP ' + deltaText(selected.stats.hp - (worn == null ? 0 : worn.stats.hp))}
                </CellName>
                <Chip type="button" data-control="equip" data-item-id={selected.id} onPointerDown={stopHud} onClick={() => onEquip(selected.id)} style={{ minHeight: TOUCH_MIN, minWidth: TOUCH_MIN }}>Equip</Chip>
            </CompareCard>}
            {slots.map(slot => {
                const id = loadout[slot]
                if (id == null) return null
                return <Chip
                    key={'off-' + slot}
                    type="button"
                    data-control="unequip"
                    data-slot={slot}
                    onPointerDown={stopHud}
                    onClick={() => onUnequip(slot)}
                    style={{ minHeight: TOUCH_MIN }}
                >
                    {'Unequip ' + SLOT_LABEL[slot]}
                </Chip>
            })}
        </>}
    </>
}

function BagPanel({
    bag,
    loadout,
    catalog,
    wallet,
    totals,
    base,
    itemDefs,
    tab,
    onTab,
    onEquip,
    onUnequip,
    onUse,
    onDrop,
    onClose,
}: {
    bag: Bag
    loadout: Loadout
    catalog: Record<string, CatalogEntry>
    wallet: Wallet
    totals: { attack: number, defense: number, speed: number, hp: number }
    base: { attack: number, defense: number, speed: number, hp: number }
    itemDefs: ItemDef[]
    tab: 'bag' | 'gear'
    onTab: (tab: 'bag' | 'gear') => void
    onEquip: (id: string) => void
    onUnequip: (slot: Slot) => void
    onUse: (id: string) => void
    onDrop: (id: string) => void
    onClose: () => void
}): JSX.Element {
    return <BagBox data-control="bag-panel" data-game-ui data-bag-tab={tab}>
        <SheetPin data-sheet-pin>
            <BagHead>
                <StoreSize>{tab === 'gear' ? 'Gear' : 'Bag'}</StoreSize>
                <Chip type="button" data-control="bag-close" onPointerDown={stopHud} onClick={onClose} style={{ minHeight: TOUCH_MIN, minWidth: TOUCH_MIN }}>Close</Chip>
            </BagHead>
            <TabRow>
                <Chip type="button" data-control="bag-tab" data-bag-tab="bag" onPointerDown={stopHud} onClick={() => onTab('bag')} style={{ minHeight: TOUCH_MIN, minWidth: TOUCH_MIN }}>Bag</Chip>
                <Chip type="button" data-control="gear-tab" data-bag-tab="gear" onPointerDown={stopHud} onClick={() => onTab('gear')} style={{ minHeight: TOUCH_MIN, minWidth: TOUCH_MIN }}>Gear</Chip>
            </TabRow>
        </SheetPin>
        <SheetBody data-sheet-body>
            <GearBagBody
                bag={bag}
                loadout={loadout}
                catalog={catalog}
                wallet={wallet}
                totals={totals}
                base={base}
                itemDefs={itemDefs}
                tab={tab}
                onEquip={onEquip}
                onUnequip={onUnequip}
                onUse={onUse}
                onDrop={onDrop}
            />
        </SheetBody>
    </BagBox>
}

function SaveList({
    saves,
    bytes,
    error,
    onLoad,
    onDelete,
}: {
    saves: WorldSave[]
    bytes: number
    error: string | null
    onLoad: (save: WorldSave) => void
    onDelete: (id: string) => void
}): JSX.Element {
    return <SavesPanel>
        <StoreSize>Asset store {formatBytes(bytes)}</StoreSize>
        {error != null && <Problem role="alert">{error}</Problem>}
        {saves.length === 0 && error == null && <Note>No saves yet. A save keeps the world and where you were standing.</Note>}
        {saves.map(save =>
            <SaveRow key={save.id}>
                <SaveText>
                    <SaveName>{save.name}</SaveName>
                    <SaveWhen>{new Date(save.savedAt).toLocaleString()}</SaveWhen>
                </SaveText>
                <RowButtons>
                    <Chip type="button" data-control="load-save" onPointerDown={stopHud} onClick={() => onLoad(save)}>Load</Chip>
                    <Chip type="button" onPointerDown={stopHud} onClick={() => onDelete(save.id)}>Delete</Chip>
                </RowButtons>
            </SaveRow>
        )}
    </SavesPanel>
}

function JumpButton({ input }: { input: WorldInput }): JSX.Element {
    return <Jump
        type="button"
        data-game-ui
        data-control="jump"
        aria-label="Jump"
        onPointerDown={(event) => {
            event.stopPropagation()
            event.preventDefault()
            input.jump = true
        }}
    >
        <Arrow viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 5l7 8h-4.2v6h-5.6v-6H5l7-8z" />
        </Arrow>
    </Jump>
}

function useTouchControls(): boolean {
    const [touch, setTouch] = useState(() => wantsTouchControls())
    useEffect(() => {
        const update = () => setTouch(wantsTouchControls())
        const query = window.matchMedia('(pointer: coarse)')
        if (query.addEventListener != null) query.addEventListener('change', update)
        else query.addListener(update)
        window.addEventListener('resize', update)
        return () => {
            if (query.removeEventListener != null) query.removeEventListener('change', update)
            else query.removeListener(update)
            window.removeEventListener('resize', update)
        }
    }, [])
    return touch
}

function wantsTouchControls(): boolean {
    return window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 900
}

function isControl(target: EventTarget): boolean {
    if (!(target instanceof Element)) return false
    return target.closest('button, a, input, textarea, select, [data-control], [data-game-ui], [data-host-migration-prompt]') != null
}

function asNetPose(data: unknown): (Pose & { id: string, look?: AvatarLook | null }) | null {
    if (data == null || typeof data !== 'object') return null
    const pose = data as Pose & { id?: string, look?: AvatarLook | null }
    if (typeof pose.id !== 'string') return null
    if (typeof pose.x !== 'number' || typeof pose.y !== 'number' || typeof pose.z !== 'number') return null
    if (typeof pose.yaw !== 'number' || typeof pose.anim !== 'number') return null
    return {
        id: pose.id,
        x: pose.x,
        y: pose.y,
        z: pose.z,
        yaw: pose.yaw,
        anim: Math.max(0, Math.min(3, pose.anim | 0)),
        look: pose.look == null ? null : pose.look,
    }
}

function BagIcon(): JSX.Element {
    return <Glyph viewBox="0 0 24 24" aria-hidden="true">
        <path d="M7 8V7a5 5 0 0 1 10 0v1h2.2A1.8 1.8 0 0 1 21 9.8v9.4A1.8 1.8 0 0 1 19.2 21H4.8A1.8 1.8 0 0 1 3 19.2V9.8A1.8 1.8 0 0 1 4.8 8H7zm2 0h6V7a3 3 0 0 0-6 0v1z" />
    </Glyph>
}

function QuestIcon(): JSX.Element {
    return <Glyph viewBox="0 0 24 24" aria-hidden="true">
        <path d="M7 3h8.5A2.5 2.5 0 0 1 18 5.5V20l-3.2-1.8L12 20l-2.8-1.8L6 20V5.5A2.5 2.5 0 0 1 8.5 3H7zm2 5h6v1.6H9V8zm0 3.2h6v1.6H9v-1.6z" />
    </Glyph>
}

function SwordIcon(): JSX.Element {
    return <Glyph viewBox="0 0 24 24" aria-hidden="true">
        <path d="M14.8 3.2 20.8 9l-1.5 1.5-1.4-1.4-6.7 6.7 1.8 1.8-1.4 1.4-1.8-1.8-1.6 1.6-1.5-1.5 1.6-1.6-1.8-1.8 1.4-1.4 1.8 1.8 6.7-6.7-1.4-1.4L14.8 3.2z" />
    </Glyph>
}

function HandIcon(): JSX.Element {
    return <Glyph viewBox="0 0 24 24" aria-hidden="true">
        <path d="M8 11V6.8A1.3 1.3 0 0 1 10.6 6.8V11h.5V5.6A1.3 1.3 0 0 1 13.7 5.6V11h.5V6.8A1.3 1.3 0 0 1 16.8 6.8V12h.4V9.2A1.3 1.3 0 0 1 18.5 9.2V15c0 3-2.2 5.2-5.3 5.2H11c-2.6 0-4.6-1.6-5.2-4L4.6 12A1.3 1.3 0 0 1 7 11.2L8 12.4V11z" />
    </Glyph>
}

const Root = styled.div`
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    left: 0;
    overflow: hidden;
    touch-action: none;
    background: #8ec8f0;
    user-select: none;
`

const Canvas = styled.canvas`
    width: 100%;
    height: 100%;
    display: block;
    touch-action: none;
`

const Loading = styled.div`
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    padding: 12px 18px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.88);
    color: #24533a;
    font-weight: 650;
    letter-spacing: 0.01em;
    pointer-events: none;
`

const glass = 'rgba(18, 22, 26, 0.42)'
const glassBorder = '1px solid rgba(255, 255, 255, 0.16)'

const Hud = styled.div`
    position: absolute;
    z-index: 6;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    pointer-events: none;
`

const TopStrip = styled.div`
    position: absolute;
    top: 52px;
    left: 8px;
    right: 8px;
    height: ${TOP_STRIP}px;
    box-sizing: border-box;
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: transparent;
    border: 0;
    box-shadow: none;
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
    pointer-events: none;
    color: #f4efe4;
`

const CornerPill = styled.div`
    width: fit-content;
    height: ${TOP_STRIP}px;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 0 4px;
    border-radius: 999px;
    background: ${glass};
    border: ${glassBorder};
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    pointer-events: auto;
    color: #f4efe4;
`

const IconBtn = styled.button`
    position: relative;
    width: 44px;
    height: 44px;
    margin: 0;
    padding: 0;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: #f7f1e4;
    font: inherit;
    font-size: 16px;
    line-height: 44px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    pointer-events: auto;
`

const WalletChip = styled.div`
    margin-left: 0;
    color: #f3e2b3;
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.02em;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.55);
    white-space: nowrap;
`

const DotBadge = styled.span`
    position: absolute;
    top: 5px;
    right: 1px;
    min-width: 12px;
    height: 12px;
    padding: 0 3px;
    border-radius: 999px;
    background: #d7b56a;
    color: #1a1612;
    font-size: 9px;
    font-weight: 800;
    line-height: 12px;
`

const WorldDrawer = styled.div`
    position: absolute;
    z-index: 8;
    top: 98px;
    left: 12px;
    right: ${BAG_GUTTER}px;
    max-width: 420px;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px;
    border-radius: 16px;
    background: rgba(18, 22, 26, 0.72);
    border: ${glassBorder};
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    color: #f4efe4;
    pointer-events: auto;
    max-height: min(62vh, 420px);
    overflow: auto;
`

const Prompt = styled.form`
    display: flex;
    gap: 8px;
    pointer-events: auto;
`

const PromptInput = styled.input`
    flex: 1;
    min-width: 0;
    min-height: ${TOUCH_MIN}px;
    font: inherit;
    font-size: 15px;
    padding: 8px 12px;
    border-radius: 12px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    background: rgba(255, 255, 255, 0.08);
    color: #f7f1e4;
    user-select: text;
    -webkit-user-select: text;
    &::placeholder { color: rgba(244, 239, 228, 0.62); }
`

const PromptButton = styled.button`
    font: inherit;
    font-size: 14px;
    font-weight: 700;
    min-height: ${TOUCH_MIN}px;
    padding: 8px 12px;
    border-radius: 12px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    background: rgba(215, 181, 106, 0.88);
    color: #1a1612;
    &:disabled { opacity: ${IMAGINE_DISABLED_OPACITY}; }
`

const Practice = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    pointer-events: auto;
`

const DrawerRow = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
`

const PlaceLine = styled.div`
    font-size: 13px;
    font-weight: 700;
    color: #f3e2b3;
`

const OfflineLine = styled.div`
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: rgba(244, 239, 228, 0.72);
`

const OfflineDot = styled.span`
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #d7b56a;
`

const DrawerNote = styled.div`
    font-size: 12px;
    color: rgba(244, 239, 228, 0.86);
`

const Chip = styled.button`
    font: inherit;
    font-size: 13px;
    font-weight: 650;
    box-sizing: border-box;
    padding: 6px 10px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    background: rgba(255, 255, 255, 0.08);
    color: #f4efe4;
    min-width: ${TOUCH_MIN}px;
    min-height: ${TOUCH_MIN}px;
    &:disabled { opacity: 0.55; }
`

const HealthRow = styled.div`
    position: absolute;
    top: 94px;
    left: 12px;
    width: ${HP_WIDTH}px;
    height: ${HP_HEIGHT}px;
    pointer-events: none;
`

const HealthTrack = styled.div`
    width: 100%;
    height: ${HP_HEIGHT}px;
    border-radius: 999px;
    background: rgba(18, 22, 26, 0.42);
    overflow: hidden;
    pointer-events: none;
`

const HealthFill = styled.div<{ $tone: 'ok' | 'mid' | 'low' }>`
    height: 100%;
    background: ${p => p.$tone === 'ok' ? '#3dcc7a' : p.$tone === 'mid' ? '#e0b15a' : '#e07a62'};
    border-radius: 999px;
`

const Stats = styled.div<{ $rose?: boolean }>`
    align-self: flex-start;
    font-size: 12px;
    font-weight: 700;
    color: #f4efe4;
`

const SrOnly = styled.div`
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
`

const HiddenNote = styled.span`
    position: absolute;
    width: max-content;
    height: auto;
    overflow: visible;
    clip: rect(0 0 0 0);
    clip-path: inset(50%);
    white-space: nowrap;
    opacity: 0;
    pointer-events: none;
`

const NameTag = styled.div`
    position: fixed;
    z-index: 6;
    transform: translate(-50%, -120%);
    padding: 2px 8px;
    border-radius: 999px;
    background: rgba(18, 22, 26, 0.46);
    color: #f4efe4;
    font-size: 12px;
    font-weight: 700;
    pointer-events: none;
    white-space: nowrap;
`

const Note = styled.p`
    margin: 0;
    font-size: 13px;
    color: #f4efe4;
    background: rgba(18, 22, 26, 0.5);
    border-radius: 10px;
    padding: 6px 10px;
    pointer-events: none;
`

const Problem = styled.p`
    margin: 0;
    font-size: 13px;
    color: #f0b4a8;
    pointer-events: auto;
`

const CompassStrip = styled.div`
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: fit-content;
    min-width: 96px;
    max-width: 120px;
    height: 16px;
    pointer-events: none;
    color: #f4efe4;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.72), 0 0 8px rgba(12, 16, 20, 0.45);
`

const CompassPip = styled.span<{ $quest: boolean }>`
    position: absolute;
    top: 0;
    transform: translateX(-50%);
    font-size: ${p => p.$quest ? '12px' : '9px'};
    line-height: 16px;
    color: ${p => p.$quest ? '#f3e2b3' : 'rgba(244, 239, 228, 0.82)'};
`

const CompassLead = styled.span`
    display: block;
    font-size: 12px;
    line-height: 16px;
    text-align: center;
    white-space: nowrap;
    color: #f3e2b3;
`

const GlideBadge = styled.div`
    position: absolute;
    left: 50%;
    bottom: 148px;
    transform: translateX(-50%);
    width: 28px;
    height: 18px;
    line-height: 18px;
    text-align: center;
    font-size: 14px;
    color: rgba(244, 239, 228, 0.88);
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.7);
    pointer-events: none;
`

const Whisper = styled.div`
    position: absolute;
    left: 50%;
    bottom: 118px;
    transform: translateX(-50%);
    max-width: min(280px, calc(100% - 140px));
    box-sizing: border-box;
    padding: 6px 12px;
    border-radius: 999px;
    background: ${glass};
    border: ${glassBorder};
    backdrop-filter: blur(8px);
    color: #f7f1e4;
    font-size: 13px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    pointer-events: none;
`

const HostPrompt = styled.div`
    position: absolute;
    z-index: 14;
    left: 50%;
    top: 38%;
    transform: translate(-50%, -50%);
    width: min(320px, calc(100% - 32px));
    padding: 14px;
    border-radius: 16px;
    background: rgba(18, 22, 26, 0.94);
    border: 1px solid rgba(246, 224, 94, 0.5);
    color: #fff5d6;
    pointer-events: auto;
`

const HostText = styled.div`
    font-size: 14px;
    font-weight: 750;
    line-height: 1.35;
`

const HostRow = styled.div`
    display: flex;
    gap: 8px;
    margin-top: 12px;
`

const HostBtn = styled.button`
    flex: 1;
    min-height: 44px;
    height: 44px;
    border-radius: 12px;
    border: 1px solid rgba(246, 224, 94, 0.55);
    background: rgba(246, 224, 94, 0.16);
    color: #fff5d6;
    font: inherit;
    font-weight: 800;
`

const Nearby = styled.button<{ $open?: boolean }>`
    position: absolute;
    z-index: 9;
    left: 50%;
    bottom: 92px;
    transform: translateX(-50%);
    max-width: min(${p => p.$open ? '220px' : '180px'}, calc(100% - ${BAG_GUTTER}px - 24px));
    min-height: ${TOUCH_MIN}px;
    min-width: ${p => p.$open ? '132px' : '44px'};
    padding: ${p => p.$open ? '10px 16px' : '6px 12px'};
    border-radius: 999px;
    background: ${glass};
    border: ${glassBorder};
    color: #f7f1e4;
    font: inherit;
    font-size: ${p => p.$open ? '14px' : '12px'};
    font-weight: ${p => p.$open ? 750 : 600};
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    pointer-events: auto;
    cursor: pointer;
    touch-action: manipulation;
`

const SavesPanel = styled.div`
    pointer-events: auto;
    max-height: 28vh;
    overflow: auto;
    background: rgba(12, 14, 16, 0.55);
    border-radius: 12px;
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 8px;
`

const StoreSize = styled.div`
    font-size: 13px;
    font-weight: 700;
    color: #f3e2b3;
`

const SaveRow = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
`

const SaveText = styled.div`
    min-width: 0;
`

const SaveName = styled.div`
    font-weight: 700;
    color: #f4efe4;
`

const SaveWhen = styled.div`
    font-size: 12px;
    color: rgba(244, 239, 228, 0.7);
`

const RowButtons = styled.div`
    display: flex;
    gap: 6px;
    flex-shrink: 0;
`

const Hint = styled.div`
    position: absolute;
    left: ${HINT_LEFT}px;
    right: ${HINT_RIGHT}px;
    bottom: 64px;
    max-width: ${HINT_MAX}px;
    margin-left: auto;
    margin-right: auto;
    padding: 4px 10px;
    color: rgba(244, 239, 228, 0.72);
    font-size: 12px;
    text-align: center;
    pointer-events: none;
    box-sizing: border-box;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.45);
`

const BagBox = styled.div`
    position: absolute;
    z-index: 8;
    left: ${DESKTOP_BAG_LEFT}px;
    bottom: ${DESKTOP_BAG_BOTTOM}px;
    width: min(${DESKTOP_BAG_MAX_WIDTH}px, calc(100% - ${DESKTOP_BAG_LEFT}px - ${BAG_GUTTER}px));
    max-height: 62vh;
    box-sizing: border-box;
    @media (pointer: coarse), (max-width: 900px) {
        left: ${PHONE_BAG_LEFT}px;
        right: ${BAG_GUTTER}px;
        top: auto;
        height: auto;
        max-height: ${PHONE_BAG_MAX_VH}vh;
        bottom: calc(${PHONE_BAG_BOTTOM}px + env(safe-area-inset-bottom));
        width: auto;
    }
    overflow: hidden;
    background: rgba(18, 22, 26, 0.78);
    border: ${glassBorder};
    backdrop-filter: blur(10px);
    border-radius: 16px;
    padding: 0;
    display: flex;
    flex-direction: column;
    pointer-events: auto;
    color: #f4efe4;
`

const SheetPin = styled.div`
    position: sticky;
    top: 0;
    z-index: 3;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 10px 8px;
    background: rgba(18, 22, 26, 0.94);
`

const SheetBody = styled.div`
    overflow: auto;
    padding: 8px 10px 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-height: 0;
`

const BagHead = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
`

const BarkBubble = styled.div`
    position: absolute;
    z-index: 4;
    transform: translate(-50%, -120%);
    box-sizing: border-box;
    min-width: 96px;
    max-width: 188px;
    padding: 3px 8px;
    border-radius: 12px;
    background: rgba(255, 251, 242, 0.90);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    color: #26211c;
    font-size: 11px;
    line-height: 1.25;
    pointer-events: none;
    box-shadow: 0 6px 16px rgba(20, 40, 24, 0.16);
    @media (max-width: 600px) {
        max-width: 148px;
    }
`

const Stick = styled.div`
    position: absolute;
    z-index: 5;
    left: ${JOYSTICK_LEFT}px;
    bottom: calc(${JOYSTICK_BOTTOM}px + env(safe-area-inset-bottom));
    width: ${JOYSTICK_SIZE}px;
    height: ${JOYSTICK_SIZE}px;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.12);
    border: 1px solid rgba(255, 255, 255, 0.28);
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
    touch-action: none;
`

const Knob = styled.div`
    position: absolute;
    left: 50%;
    top: 50%;
    width: 30px;
    height: 30px;
    margin-left: -15px;
    margin-top: -15px;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.55);
    box-shadow: 0 2px 8px rgba(20, 40, 20, 0.22);
`

const ActionStack = styled.div<{ $touch: boolean, $spread: boolean }>`
    position: absolute;
    z-index: 6;
    pointer-events: none;
    ${p => p.$touch ? `
        left: ${PHONE_ACTION_LEFT}px;
        bottom: calc(${PHONE_ACTION_BOTTOM}px + env(safe-area-inset-bottom));
        display: flex;
        flex-direction: row;
        gap: 8px;
    ` : `
        left: ${DESKTOP_STACK_LEFT}px;
        bottom: calc(${DESKTOP_STACK_BOTTOM}px + env(safe-area-inset-bottom));
        display: flex;
        flex-direction: row;
        position: absolute;
        gap: ${p.$spread ? '8px' : '0'};
    `}
`

const Round = styled.button<{ $hidden: boolean, $dim: boolean }>`
    width: ${PHONE_BTN}px;
    height: ${PHONE_BTN}px;
    margin: 0;
    box-sizing: border-box;
    position: relative;
    z-index: 1;
    opacity: ${p => p.$dim ? 0.45 : 1};
    visibility: ${p => p.$hidden ? 'hidden' : 'visible'};
    pointer-events: ${p => p.$hidden ? 'none' : 'auto'};
    padding: 0;
    border-radius: 50%;
    border: 1px solid rgba(255, 255, 255, 0.22);
    background: rgba(18, 22, 26, 0.34);
    color: #f7f1e4;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    touch-action: none;
    &:active { transform: scale(0.94); background: rgba(215, 181, 106, 0.28); }
`

const Jump = styled.button`
    position: relative;
    z-index: 1;
    width: ${PHONE_BTN}px;
    height: ${PHONE_BTN}px;
    margin: 0;
    box-sizing: border-box;
    pointer-events: auto;
    padding: 0;
    border-radius: 50%;
    border: 1px solid rgba(255, 255, 255, 0.22);
    background: rgba(18, 22, 26, 0.34);
    color: #f7f1e4;
    touch-action: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    &:active {
        transform: scale(0.94);
    }
`

const Dock = styled.button<{ $hidden: boolean, $dim: boolean }>`
    width: ${DESKTOP_BUTTON}px;
    height: ${DESKTOP_BUTTON}px;
    margin: 0;
    box-sizing: border-box;
    opacity: ${p => p.$hidden ? 0 : p.$dim ? 0.45 : 1};
    visibility: visible;
    pointer-events: ${p => p.$hidden ? 'none' : 'auto'};
    padding: 0;
    position: ${p => p.$hidden ? 'absolute' : 'relative'};
    left: ${p => p.$hidden ? '0' : 'auto'};
    top: ${p => p.$hidden ? '0' : 'auto'};
    border-radius: 10px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    background: rgba(18, 22, 26, 0.38);
    color: #f7f1e4;
`

const DockKey = styled.span`
    font-size: 12px;
    font-weight: 750;
`

const DialoguePanel = styled.div`
    position: absolute;
    z-index: 5;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px;
    overflow: auto;
    pointer-events: auto;
    background: rgba(18, 22, 26, 0.78);
    color: #f4efe4;
    border: ${glassBorder};
    backdrop-filter: blur(10px);
    border-radius: 16px;
`

const ChoiceGrid = styled.div`
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
`

const ChoiceButton = styled.button<{ $bye: boolean, $quest?: boolean }>`
    box-sizing: border-box;
    width: 100%;
    min-width: ${TOUCH_MIN}px;
    min-height: ${TOUCH_MIN}px;
    margin: 0;
    padding: 8px 10px;
    border-radius: 12px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: ${p => p.$bye ? 'rgba(198, 72, 48, 0.82)' : p.$quest ? 'rgba(61, 140, 90, 0.88)' : 'rgba(255, 255, 255, 0.1)'};
    color: #f7f1e4;
    font: inherit;
    font-size: 14px;
    font-weight: 700;
    line-height: 1.2;
    text-align: left;
    touch-action: manipulation;
`

const Speech = styled.div`
    position: absolute;
    top: 100px;
    left: 12px;
    min-width: 140px;
    max-width: min(260px, 68vw);
    background: rgba(255, 251, 242, 0.90);
    backdrop-filter: blur(8px);
    color: #26211c;
    border-radius: 16px 16px 16px 4px;
    padding: 8px 12px;
    pointer-events: none;
`

const SpeechName = styled.div`
    font-weight: 700;
`

const SpeechLine = styled.div`
    margin-top: 2px;
`

const Bonus = styled.span`
    margin-left: 6px;
    font-weight: 650;
    color: #d7b56a;
`

const TrackerBox = styled.button`
    position: absolute;
    z-index: 6;
    box-sizing: border-box;
    width: fit-content;
    max-width: min(210px, calc(100% - 124px));
    text-align: left;
    padding: 2px 8px;
    border-radius: 999px;
    border: 0;
    background: rgba(15, 20, 24, 0.38);
    backdrop-filter: blur(4px);
    -webkit-backdrop-filter: blur(4px);
    color: #f4efe4;
    font: inherit;
    pointer-events: auto;
    overflow: hidden;
`

const TrackerTitle = styled.div`
    font-size: 12px;
    font-weight: 700;
    line-height: 20px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    pointer-events: auto;
    color: #fff;
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.95), 0 0 6px rgba(0, 0, 0, 0.85);
`

const OnboardCard = styled.div`
    position: absolute;
    z-index: 8;
    left: 12px;
    top: 128px;
    max-width: min(220px, calc(100% - 124px));
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: min(280px, calc(100% - 124px));
    padding: 4px 4px 4px 10px;
    border-radius: 14px;
    background: rgba(15, 20, 24, 0.72);
    border: 1px solid rgba(255, 255, 255, 0.16);
    color: #f7f1e4;
    pointer-events: auto;
`

const OnboardText = styled.div`
    font-size: 13px;
    font-weight: 800;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
`

const FriendsDock = styled.div`
    position: absolute;
    z-index: 7;
    left: 12px;
    top: 228px;
    width: min(124px, calc(100% - 124px));
    display: flex;
    flex-direction: column;
    gap: 0;
    padding: 0;
    border-radius: 12px;
    background: rgba(15, 20, 24, 0.42);
    color: #f7f1e4;
    pointer-events: auto;
    font-size: 11px;
`

const FriendRow = styled.div`
    display: flex;
    align-items: center;
    gap: 4px;
`

const OnboardSkip = styled.button`
    min-width: 44px;
    min-height: 44px;
    height: 44px;
    padding: 0 12px;
    border-radius: 12px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    background: rgba(255, 255, 255, 0.08);
    color: #f7f1e4;
    font: inherit;
    font-size: 13px;
    font-weight: 800;
`

const LogSheet = styled.div`
    position: absolute;
    z-index: 7;
    box-sizing: border-box;
    overflow: hidden;
    background: rgba(18, 22, 26, 0.78);
    border: ${glassBorder};
    backdrop-filter: blur(10px);
    border-radius: 16px;
    padding: 0;
    display: flex;
    flex-direction: column;
    pointer-events: auto;
    color: #f4efe4;
`

const TabRow = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
`

const Badge = styled.span`
    margin-left: 6px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.02em;
    color: #1a1612;
    background: #d7b56a;
    border-radius: 999px;
    padding: 2px 6px;
`

const Glyph = styled.svg`
    width: 18px;
    height: 18px;
    fill: currentColor;
`

const Arrow = styled.svg`
    width: 22px;
    height: 22px;
    fill: currentColor;
`

const ItemGrid = styled.div`
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 6px;
`

const ItemCell = styled.button`
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 6px 4px;
    border-radius: 10px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    background: rgba(255, 255, 255, 0.08);
    color: #f4efe4;
    font: inherit;
`

const CellName = styled.span`
    font-size: 11px;
    font-weight: 650;
    text-align: center;
    line-height: 1.2;
`

const DetailRow = styled.div`
    display: flex;
    flex-direction: column;
    gap: 6px;
`

const ActionButtons = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
`

const PaperDoll = styled.div`
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
`

const DollSlot = styled.div`
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 6px;
    border-radius: 10px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    background: rgba(255, 255, 255, 0.06);
    font: inherit;
    color: #f4efe4;
`

const TotalsRow = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    font-size: 12px;
    font-weight: 700;
    color: #f3e2b3;
`

const CompareCard = styled.div`
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.08);
    color: #f4efe4;
`
