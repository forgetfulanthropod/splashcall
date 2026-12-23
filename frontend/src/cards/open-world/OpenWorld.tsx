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
import { jumpPressed } from './input'
import {
    BAG_GUTTER,
    BUTTON,
    DESKTOP_BAG_BOTTOM,
    DESKTOP_BAG_LEFT,
    DESKTOP_BAG_MAX_WIDTH,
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
    HINT_RIGHT,
    IMAGINE_DISABLED_OPACITY,
    NOTICE_MS,
    PHONE_BAG_BOTTOM,
    PHONE_BAG_LEFT,
    PHONE_BAG_MAX_VH,
    showTalkCue,
    PHONE_CHROME_BOTTOM,
    PHONE_COL_A,
    PHONE_COL_GAP,
    PHONE_PLACEHOLDER,
    PHONE_ROW_GAP,
    PHONE_ROW_LOW,
    STACK_GAP,
    TOUCH_MIN,
} from './layout'
import { imageToTexturePixels, WorldArt } from './paint'
import { worldSeed } from './rng'
import { assetStoreBytes, formatBytes, listWorldSaves, loadWorldSave, rememberWorld, removeWorldSave, writeWorldSave } from './saves'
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
    const [hint, setHint] = useState(true)
    const [session, setSession] = useState<Session>(() => ({
        spec: withCurrency(practiceWorlds()[0]),
        player: null,
        pixels: null,
        placements: null,
        art: null,
        revision: 0,
        collectedGems: [],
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
    const [field, setField] = useState({ hostile: 0, peaceful: 0, nearby: '', radar: '', x: 0, z: 0 })
    const [playingLocal, setPlayingLocal] = useState(false)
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
    const offlineNoticeShown = useRef(false)
    const aiLive = useRef(false)
    const [error, setError] = useState<string | null>(null)
    const [savesOpen, setSavesOpen] = useState(false)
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
        const world = mountWorld(canvas, inputRef.current, {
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
            relations: session.relations,
            owtest: owtestRequested(),
            onEvent: (event: WorldEvent): boolean => {
                if (event.type === 'gem') {
                    if (collectedRef.current.indexOf(event.id) >= 0) return false
                    collectedRef.current = collectedRef.current.concat(event.id)
                    applyQuest({ type: 'gem', value: event.value })
                    setToast('+' + event.value + ' ◆')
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
                setHealth(status.health)
                setMaxHealth(status.maxHealth)
                setField({
                    hostile: status.hostile,
                    peaceful: status.peaceful,
                    nearby: status.nearby,
                    radar: status.radar,
                    x: status.x,
                    z: status.z,
                })
                if (status.respawned) {
                    setRespawned(true)
                    window.setTimeout(() => {
                        if (alive) setRespawned(false)
                    }, 1600)
                }
            },
        })
        worldRef.current = world
        return () => {
            alive = false
            world.dispose()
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
            emitDataEvent('OpenWorld-pose', { ...pose, id: selfId })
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
            if (event.code === 'Space' || MOVE_CODES.indexOf(event.code) >= 0) event.preventDefault()
            if (jumpPressed({ code: event.code, repeat: event.repeat, typing: false })) input.jump = true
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
            if (event.code === 'KeyE' && !event.repeat) input.interact = true
            if (event.code === 'KeyI' && !event.repeat) setBagOpen(open => !open)
            if (event.code === 'KeyJ' && !event.repeat) {
                setJournalOpen(open => !open)
                setJournalTab('quests')
            }
            if (event.code === 'Escape' && !event.repeat) {
                setJournalOpen(false)
                setBagOpen(false)
            }
            keys[event.code] = true
            sync()
            setHint(false)
        }
        function onKeyUp(event: KeyboardEvent): void {
            keys[event.code] = false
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
        const timer = window.setTimeout(() => setHint(false), 6500)
        return () => window.clearTimeout(timer)
    }, [hint, touch])

    useEffect(() => {
        if (toast == null) return undefined
        const timer = window.setTimeout(() => setToast(null), NOTICE_MS)
        return () => window.clearTimeout(timer)
    }, [toast])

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
        const timer = window.setInterval(() => {
            setPlates(worldRef.current == null ? [] : worldRef.current.nameplates())
            const nextBark = dialogueRef.current != null || worldRef.current == null ? null : worldRef.current.bark()
            setBark(nextBark)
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
            frameReport: () => worldRef.current == null ? null : worldRef.current.frameReport(),
            livingGems: (): { id: string, item: string, alive: boolean, visible: boolean }[] => (
                worldRef.current == null ? [] : worldRef.current.livingGems()
            ),
            pickups: (): { id: string, item: string, alive: boolean, visible: boolean }[] => (
                worldRef.current == null ? [] : worldRef.current.pickups()
            ),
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
                const world = worldRef.current
                if (world == null || world.frameTalk(id) !== true) return false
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
            interact: (): void => { inputRef.current.interact = true },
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
        return () => {
            if (host.__openWorld === hook) delete host.__openWorld
        }
    }, [])

    useEffect(() => {
        document.body.classList.add('open-world-card')
        const cluster = document.querySelector<HTMLElement>('.chrome-cluster')
        if (cluster != null) {
            cluster.style.bottom = touch
                ? `calc(${PHONE_CHROME_BOTTOM}px + env(safe-area-inset-bottom))`
                : ''
        }
        return () => {
            document.body.classList.remove('open-world-card')
            const node = document.querySelector<HTMLElement>('.chrome-cluster')
            if (node != null) node.style.bottom = ''
        }
    }, [touch])

    function onPointerDown(event: React.PointerEvent<HTMLDivElement>): void {
        if (event.button !== 0) return
        if (isControl(event.target)) return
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
            if (nearbyRef.current.indexOf('Take ') === 0) inputRef.current.interact = true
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
        setField({ hostile: 0, peaceful: 0, nearby: '', radar: '', x: 0, z: 0 })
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
        collectedRef.current = kept.collectedGems.slice()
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
        setSession(current => ({
            spec,
            player,
            pixels,
            placements,
            art,
            revision: current.revision + 1,
            collectedGems: kept.collectedGems.slice(),
            relations: kept.relations == null ? null : kept.relations,
        }))
    }

    function openPractice(spec: WorldSpec): void {
        setPlayingLocal(false)
        setBanner(null)
        setToast('Practice world. It works with no server.')
        showWorld(withCurrency(spec), null, null, null, null, null)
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
        setBanner('Practice world. The creator is offline.')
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
        try {
            await writeWorldSave(session.spec, player, {
                wallet: walletRef.current,
                collectedGems: collectedRef.current.slice(),
                relations: worldRef.current == null ? null : worldRef.current.relations(),
                bag: bagRef.current,
                loadout: loadoutRef.current,
                quests: {
                    progress: questRef.current,
                    talkLog: talkLogRef.current,
                    giveLog: giveLogRef.current,
                    gemsSince: gemsSinceRef.current,
                    gemsTaken: gemsTakenRef.current,
                },
            })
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
        inputRef.current.attack = true
    }

    nearbyRef.current = field.nearby
    const bagCount = bagTotal(bag)
    const interactLabel = field.nearby.indexOf('Take ') === 0 ? 'Take' : 'Talk'
    const showTalkButton = showTalkCue(dialogue != null, interactLabel)
    const showNearby = field.nearby !== '' && showTalkCue(dialogue != null, field.nearby)

    return <Root data-weapon-equipped={weaponEquipped(loadout) ? '1' : '0'} data-interact-ticks={interactTicks} data-gem-count={wallet.gems} data-bag-count={bagCount}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onContextMenu={(event) => event.preventDefault()}
    >
        <Canvas ref={canvasRef} />
        {!ready && <Loading>Opening {session.spec.name}…</Loading>}
        <Hud data-control="hud" data-game-ui>
            <Prompt onSubmit={onImagine}>
                <PromptInput
                    aria-label="What world do you imagine?"
                    placeholder={touch ? PHONE_PLACEHOLDER : 'What world do you imagine?'}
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
            <Practice>
                {touch && <Chip
                    type="button"
                    data-control="biomes"
                    data-place={session.spec.name}
                    aria-expanded={biomesOpen}
                    onPointerDown={stopHud}
                    onClick={() => setBiomesOpen(open => !open)}
                >
                    {session.spec.name}
                </Chip>}
                {!touch && <Chip type="button" data-control="place" data-place={session.spec.name} onPointerDown={stopHud}>
                    {session.spec.name}
                </Chip>}
                {(!touch || biomesOpen) && practiceWorlds().map(world => (
                    world.name === session.spec.name ? null : <Chip key={world.name} type="button" onPointerDown={stopHud} onClick={() => { setBiomesOpen(false); openPractice(world) }}>
                        {world.name}
                    </Chip>
                ))}
                {touch ? <Chip
                    type="button"
                    data-control="world"
                    aria-expanded={worldOpen}
                    onPointerDown={stopHud}
                    onClick={() => setWorldOpen(open => !open)}
                >
                    World
                </Chip> : <>
                    <Chip type="button" data-control="save" onPointerDown={stopHud} onClick={onSave} disabled={!ready}>Save</Chip>
                    <Chip type="button" data-control="saves" onPointerDown={stopHud} onClick={toggleSaves}>Saves</Chip>
                </>}
                <Chip
                    type="button"
                    data-control="quests"
                    title="Quests"
                    onPointerDown={stopHud}
                    onClick={() => { setJournalOpen(true); setJournalTab(touch ? 'active' : 'quests') }}
                    style={{ minHeight: TOUCH_MIN, minWidth: TOUCH_MIN }}
                >
                    ★ Quests
                </Chip>
            </Practice>
            {touch && worldOpen && <WorldMenu data-control="world-menu">
                <Chip type="button" data-control="save" onPointerDown={stopHud} onClick={onSave} disabled={!ready}>Save</Chip>
                <Chip type="button" data-control="saves" onPointerDown={stopHud} onClick={toggleSaves}>Load</Chip>
            </WorldMenu>}
            <HealthRow>
                <HealthLabel>HP {health}/{maxHealth}</HealthLabel>
                <HealthTrack aria-label={`Health ${health}`}>
                    <HealthFill style={{ width: `${Math.max(0, Math.round(health / Math.max(1, maxHealth) * 100))}%` }} />
                </HealthTrack>
            </HealthRow>
            <Stats
                $rose={field.hostile > 0}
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
            </Stats>
            <Stats data-wallet>
                {'Gems ' + wallet.gems + ' · Bag ' + bagCount}
            </Stats>
            {playingLocal && banner == null && <Note>You can still play this local world.</Note>}
            {banner != null && <Note data-game-note>{banner}</Note>}
            {notice != null && <Note data-game-notice>{notice}</Note>}
            {toast != null && <Note data-game-toast>{toast}</Note>}
            {plates.map(plate => (
                <NameTag
                    key={plate.id}
                    data-npc-tag={plate.id}
                    data-disposition={plate.tag}
                    style={{ left: plate.x, top: plate.y }}
                >
                    {plate.name + ' · ' + plate.tag}
                </NameTag>
            ))}
            {bark != null && dialogue == null && <BarkBubble
                data-ambient-bark={bark.id}
                style={{ left: bark.x, top: bark.y }}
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
            {showNearby && <Note data-game-nearby>{field.nearby}</Note>}
            {error != null && <Problem role="alert">{error}</Problem>}
            {respawned && <Note>You respawned. Everyone calms down.</Note>}
            {savesOpen && <SaveList
                saves={saves}
                bytes={storeBytes}
                error={saveError}
                onLoad={onLoad}
                onDelete={onDelete}
            />}
        </Hud>
        {!bagOpen && !journalOpen && dialogue == null && <QuestTracker
            quests={session.spec.quests || []}
            rows={questRows}
            snapshot={liveSnapshot()}
            open={trackerOpen}
            touch={touch}
            viewport={viewport}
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
        {!touch && hint && dialogue == null && <Hint data-game-ui data-game-hint>WASD or arrows · Shift run · Space jump · F to attack · click a gem to take it · E to talk or take · I for the bag</Hint>}
        {touch && <Joystick input={inputRef.current} />}
        <ActionStack $touch={touch} data-control="actions" data-game-ui>
            {touch ? <>
                <JumpButton input={inputRef.current} />
                <RoundButton label="Bag" control="bag" onPress={() => setBagOpen(open => !open)} />
                <RoundButton label="Attack" control="attack" dim={dialogue != null} onPress={requestAttack} />
                <RoundButton label={interactLabel} control="interact" hidden={!showTalkButton} onPress={() => { inputRef.current.interact = true; setInteractTicks(n => n + 1) }} />
            </> : <>
                <RoundButton label="Attack" control="attack" dim={dialogue != null} onPress={requestAttack} />
                <RoundButton label={interactLabel} control="interact" hidden={!showTalkButton} onPress={() => { inputRef.current.interact = true; setInteractTicks(n => n + 1) }} />
                <RoundButton label="Bag" control="bag" onPress={() => setBagOpen(open => !open)} />
                <RoundButton label="Quests" control="quests-desktop" onPress={() => { setJournalOpen(true); setJournalTab('quests') }} />
            </>}
        </ActionStack>
    </Root>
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
    onOpen,
}: {
    quests: Quest[]
    rows: QuestProgress[]
    snapshot: import('./quests').GameSnapshot
    open: boolean
    touch: boolean
    viewport: { width: number, height: number }
    onOpen: () => void
}): JSX.Element | null {
    const tracked = rows.filter(row => row.tracked && (row.state === 'active' || row.state === 'ready' || row.state === 'available'))[0]
        || rows.filter(row => row.state === 'active' || row.state === 'ready' || row.state === 'available')[0]
    if (tracked == null) return null
    const quest = quests.filter(item => item.id === tracked.id)[0]
    if (quest == null) return null
    const lines = trackerRows(quest, tracked)
    const hint = hintFor(quest, tracked, snapshot as never)
    const rect = trackerRect(viewport.width, touch)
    const shown = open ? lines : lines.slice(0, 1)
    return <TrackerBox
        type="button"
        data-quest-tracker
        data-control="quest-tracker"
        data-game-ui
        data-quest-id={quest.id}
        onPointerDown={stopHud}
        onClick={onOpen}
        style={{ left: rect.left, bottom: rect.bottom, width: rect.width, minHeight: TOUCH_MIN }}
    >
        <TrackerTitle>{quest.title}{hint.length > 0 ? ' · ' + hint : ''}</TrackerTitle>
        {shown.map(line => (
            <TrackerLine key={line.id} data-quest-progress={line.progress}>
                {line.text + (line.need > 1 ? ' ' + line.progress : '')}
            </TrackerLine>
        ))}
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
    const max = 42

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
    hidden,
    dim,
    onPress,
}: {
    label: string
    control: string
    hidden?: boolean
    dim?: boolean
    onPress: () => void
}): JSX.Element {
    const concealed = hidden === true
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
            event.stopPropagation()
            event.preventDefault()
            onPress()
        }}
    >
        {label}
    </Round>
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
        <Stats data-wallet data-bag-wallet>
            {'Gems ' + wallet.gems + ' · Bag ' + bagTotal(bag)}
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
    return target instanceof Element && target.closest('[data-control]') != null
}

function asNetPose(data: unknown): (Pose & { id: string }) | null {
    if (data == null || typeof data !== 'object') return null
    const pose = data as Pose & { id?: string }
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
    }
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

const Hud = styled.div`
    position: absolute;
    z-index: 6;
    top: 72px;
    left: 12px;
    right: 112px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-width: 520px;
    pointer-events: none;
`

const Prompt = styled.form`
    display: flex;
    gap: 8px;
    pointer-events: auto;
`

const PromptInput = styled.input`
    flex: 1;
    min-width: 0;
    font: inherit;
    font-size: 15px;
    padding: 10px 12px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.9);
    background: rgba(255, 255, 255, 0.92);
    color: #1d2430;
    user-select: text;
    -webkit-user-select: text;
    &::placeholder { color: #607060; }
`

const PromptButton = styled.button`
    font: inherit;
    font-size: 15px;
    font-weight: 700;
    padding: 10px 14px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.9);
    background: #2f7a45;
    color: white;
    &:disabled { opacity: ${IMAGINE_DISABLED_OPACITY}; }
`

const Practice = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    pointer-events: auto;
`

const Chip = styled.button`
    font: inherit;
    font-size: 13px;
    font-weight: 650;
    box-sizing: border-box;
    padding: 6px 10px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.85);
    background: rgba(255, 255, 255, 0.88);
    color: #24533a;
    &:disabled { opacity: 0.55; }
    @media (pointer: coarse) {
        min-width: ${TOUCH_MIN}px;
        min-height: ${TOUCH_MIN}px;
        padding: 8px 12px;
    }
`

const HealthRow = styled.div`
    display: flex;
    align-items: center;
    gap: 8px;
    pointer-events: none;
`

const HealthLabel = styled.div`
    font-size: 13px;
    font-weight: 700;
    color: #163524;
    background: rgba(255, 255, 255, 0.88);
    border-radius: 999px;
    padding: 3px 8px;
`

const HealthTrack = styled.div`
    flex: 1;
    height: 12px;
    border-radius: 999px;
    background: rgba(20, 24, 20, 0.45);
    border: 2px solid rgba(255, 255, 255, 0.85);
    overflow: hidden;
    pointer-events: none;
`

const HealthFill = styled.div`
    height: 100%;
    background: #3ddc6a;
    border-radius: 999px;
`

const Stats = styled.div<{ $rose?: boolean }>`
    align-self: flex-start;
    font-size: 13px;
    font-weight: 700;
    color: ${p => p.$rose ? '#8a2430' : '#163524'};
    background: ${p => p.$rose ? 'rgba(255, 226, 226, 0.94)' : 'rgba(255, 255, 255, 0.88)'};
    border-radius: 999px;
    padding: 4px 10px;
`

const NameTag = styled.div`
    position: fixed;
    z-index: 6;
    transform: translate(-50%, -120%);
    padding: 2px 8px;
    border-radius: 999px;
    background: rgba(255, 248, 236, 0.94);
    color: #6a3b16;
    font-size: 12px;
    font-weight: 700;
    pointer-events: none;
    white-space: nowrap;
`

const Note = styled.p`
    margin: 0;
    font-size: 13px;
    color: #163524;
    background: rgba(255, 255, 255, 0.82);
    border-radius: 10px;
    padding: 6px 10px;
    pointer-events: none;
`

const Problem = styled(Note)`
    color: #9d1c1c;
    pointer-events: auto;
`

const SavesPanel = styled.div`
    pointer-events: auto;
    max-height: 42vh;
    overflow: auto;
    background: rgba(255, 255, 255, 0.94);
    border-radius: 16px;
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
`

const StoreSize = styled.div`
    font-size: 13px;
    font-weight: 700;
    color: #24533a;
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
    color: #1d2430;
`

const SaveWhen = styled.div`
    font-size: 12px;
    color: #4d5b55;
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
    bottom: ${HINT_BOTTOM}px;
    max-width: ${HINT_MAX}px;
    margin-left: auto;
    margin-right: auto;
    padding: 8px 14px;
    border-radius: 16px;
    background: rgba(255, 255, 255, 0.82);
    color: #24533a;
    font-size: 14px;
    text-align: center;
    pointer-events: none;
    box-sizing: border-box;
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
    overflow: auto;
    background: rgba(255, 255, 255, 0.96);
    border-radius: 16px;
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    pointer-events: auto;
`

const SheetPin = styled.div`
    position: sticky;
    top: 0;
    z-index: 2;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-bottom: 4px;
    background: rgba(255, 255, 255, 0.98);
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
    max-width: 180px;
    padding: 6px 10px;
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.92);
    color: #163524;
    font-size: 12px;
    pointer-events: none;
    box-shadow: 0 6px 16px rgba(20, 40, 24, 0.16);
`

const Stick = styled.div`
    position: absolute;
    z-index: 5;
    left: 18px;
    bottom: calc(58px + env(safe-area-inset-bottom));
    width: 120px;
    height: 120px;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.3);
    border: 2px solid rgba(255, 255, 255, 0.78);
    box-shadow: 0 10px 24px rgba(28, 58, 32, 0.18);
    touch-action: none;
`

const Knob = styled.div`
    position: absolute;
    left: 50%;
    top: 50%;
    width: 54px;
    height: 54px;
    margin-left: -27px;
    margin-top: -27px;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.94);
    box-shadow: 0 4px 12px rgba(20, 40, 20, 0.28);
`

const ActionStack = styled.div<{ $touch: boolean }>`
    position: absolute;
    z-index: 6;
    pointer-events: none;
    ${p => p.$touch ? `
        left: ${PHONE_COL_A}px;
        bottom: calc(${PHONE_ROW_LOW}px + env(safe-area-inset-bottom));
        display: grid;
        grid-template-columns: ${BUTTON}px ${BUTTON}px;
        column-gap: ${PHONE_COL_GAP}px;
        row-gap: ${PHONE_ROW_GAP}px;
    ` : `
        left: ${DESKTOP_STACK_LEFT}px;
        bottom: calc(${DESKTOP_STACK_BOTTOM}px + env(safe-area-inset-bottom));
        display: flex;
        flex-direction: column-reverse;
        gap: ${STACK_GAP}px;
    `}
`

const Round = styled.button<{ $hidden: boolean, $dim: boolean }>`
    width: ${BUTTON}px;
    height: ${BUTTON}px;
    margin: 0;
    box-sizing: border-box;
    position: relative;
    z-index: 1;
    opacity: ${p => p.$dim ? 0.45 : 1};
    visibility: ${p => p.$hidden ? 'hidden' : 'visible'};
    pointer-events: ${p => p.$hidden ? 'none' : 'auto'};
    padding: 0 8px;
    border-radius: 50%;
    border: 2px solid rgba(255, 255, 255, 0.9);
    background: rgba(198, 72, 48, 0.92);
    box-shadow: 0 10px 22px rgba(28, 58, 32, 0.2);
    color: white;
    font: inherit;
    font-size: 13px;
    font-weight: 750;
    touch-action: none;
    &:active { transform: scale(0.94); }
`

const Jump = styled.button`
    position: relative;
    z-index: 1;
    width: ${BUTTON}px;
    height: ${BUTTON}px;
    margin: 0;
    box-sizing: border-box;
    pointer-events: auto;
    padding: 0;
    border-radius: 50%;
    border: 2px solid rgba(255, 255, 255, 0.9);
    background: rgba(255, 255, 255, 0.9);
    box-shadow: 0 10px 22px rgba(28, 58, 32, 0.2);
    color: #2f7a45;
    touch-action: none;
    &:active {
        transform: scale(0.94);
    }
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
    background: rgba(255, 255, 255, 0.96);
    color: #1d2430;
    border-radius: 16px;
    box-shadow: 0 10px 22px rgba(28, 58, 32, 0.2);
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
    border: 1px solid rgba(22, 53, 36, 0.12);
    background: ${p => p.$bye ? 'rgba(198, 72, 48, 0.92)' : p.$quest ? '#2f7a45' : 'rgba(255, 255, 255, 0.88)'};
    color: ${p => p.$bye || p.$quest ? 'white' : '#24533a'};
    font: inherit;
    font-size: 14px;
    font-weight: 700;
    line-height: 1.2;
    text-align: left;
    touch-action: manipulation;
`

const Speech = styled.div`
    align-self: flex-start;
    max-width: 100%;
    background: white;
    color: #1d2430;
    border-radius: 16px 16px 16px 4px;
    padding: 8px 12px;
    box-shadow: 0 8px 20px rgba(20, 40, 20, 0.12);
    pointer-events: none;
`

const SpeechName = styled.div`
    font-weight: 700;
`

const SpeechLine = styled.div`
    margin-top: 2px;
`

const WorldMenu = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    pointer-events: auto;
`

const Bonus = styled.span`
    margin-left: 6px;
    font-weight: 650;
    color: #2f7a45;
`

const TrackerBox = styled.button`
    position: absolute;
    z-index: 6;
    box-sizing: border-box;
    text-align: left;
    padding: 8px 10px;
    border-radius: 12px;
    border: 1px solid rgba(255, 255, 255, 0.85);
    background: rgba(255, 255, 255, 0.92);
    color: #163524;
    font: inherit;
    pointer-events: auto;
`

const TrackerTitle = styled.div`
    font-size: 13px;
    font-weight: 750;
`

const TrackerLine = styled.div`
    font-size: 12px;
    margin-top: 2px;
`

const LogSheet = styled.div`
    position: absolute;
    z-index: 7;
    box-sizing: border-box;
    overflow: auto;
    background: rgba(255, 255, 255, 0.96);
    border-radius: 16px;
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    pointer-events: auto;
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
    color: #163524;
    background: #d7f5df;
    border-radius: 999px;
    padding: 2px 6px;
`

const Arrow = styled.svg`
    width: 34px;
    height: 34px;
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
    border: 2px solid #8a9388;
    background: rgba(255, 255, 255, 0.92);
    color: #1d2430;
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
    border: 2px solid #8a9388;
    background: rgba(247, 250, 246, 0.96);
    font: inherit;
`

const TotalsRow = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    font-size: 12px;
    font-weight: 700;
    color: #163524;
`

const CompareCard = styled.div`
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    border-radius: 12px;
    background: rgba(232, 244, 234, 0.96);
`
