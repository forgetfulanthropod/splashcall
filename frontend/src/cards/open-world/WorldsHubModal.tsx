import React, { useEffect, useMemo, useState } from 'react'
import styled from 'styled-components'
import { imagineWorldApiUrl } from '../../environment'
import { parseWdl, proceduralWdl, serializeWdl, validateWdl, WdlV1 } from './wdl'
import { proceduralAssetDataUrl, validateWorldAsset } from './world-assets'
import {
    createLocalWorld,
    fetchOnlineWorlds,
    listSavedWorlds,
    SavedWorld,
    shareUrlFor,
    specFromSaved,
    worldsBackendBase,
} from './worlds-store'
import { WorldSpec } from './spec'
import WorldThumb from './WorldThumb'
import {
    asCard,
    isLiked,
    loadDirectory,
    mergeCards,
    recordVisit,
    sortWorldCards,
    toggleLike,
    WorldCard,
} from './world-cards'
import { addFriend, COMING_SOON, Friend, joinFriend, listFriends } from './friends-store'

type Tab = 'create' | 'share' | 'browse' | 'featured' | 'popular' | 'new' | 'friends' | 'meet' | 'wdl' | 'assets'
type Biome = 'Meadow' | 'Beach' | 'Dunes' | 'Frost' | 'Ember'

type MeetPlayer = { id: string, name: string, isHost?: boolean, rttMs?: number }

type Props = {
    open: boolean
    current: SavedWorld | null
    players: MeetPlayer[]
    wdl: WdlV1
    onClose: () => void
    onPlay: (world: SavedWorld, spec: WorldSpec) => void
    onJoinRef: (ref: string) => void
    onWdl: (wdl: WdlV1) => void
    onEmote: (text: string) => void
    onAsset: (asset: WdlV1['assets'][number]) => void
    onCustomize?: () => void
}

const BIOMES: Biome[] = ['Meadow', 'Beach', 'Dunes', 'Frost', 'Ember']
const TABS: Tab[] = ['featured', 'popular', 'new', 'friends', 'create', 'share', 'browse', 'meet', 'wdl', 'assets']

function tabLabel(id: Tab): string {
    if (id === 'wdl') return 'WDL'
    if (id === 'new') return 'New'
    return id.charAt(0).toUpperCase() + id.slice(1)
}

export default function WorldsHubModal(props: Props): JSX.Element | null {
    const [tab, setTab] = useState<Tab>('create')
    const [name, setName] = useState('Harbor')
    const [biome, setBiome] = useState<Biome>('Meadow')
    const [prompt, setPrompt] = useState('')
    const [joinCode, setJoinCode] = useState('')
    const [toast, setToast] = useState('')
    const [offlineNote, setOfflineNote] = useState(false)
    const [saved, setSaved] = useState<SavedWorld[]>(() => listSavedWorlds())
    const [cards, setCards] = useState<WorldCard[]>(() => mergeCards([], listSavedWorlds()))
    const [onlineCards, setOnlineCards] = useState<WorldCard[]>([])
    const [friends, setFriends] = useState<Friend[]>(() => listFriends())
    const [joinNote, setJoinNote] = useState('')
    const [editingId, setEditingId] = useState('')
    const [editor, setEditor] = useState(() => serializeWdl(props.wdl))
    const [assetError, setAssetError] = useState('')
    const parsed = useMemo(() => parseWdl(editor), [editor])
    const onlineReady = worldsBackendBase().length > 0

    useEffect(() => {
        if (!props.open) return
        const mine = listSavedWorlds()
        setSaved(mine)
        setFriends(listFriends())
        setEditor(serializeWdl(props.wdl))
        setJoinNote('')
        loadDirectory({
            saved: mine,
            backendUrl: worldsBackendBase(),
            sameOrigin: true,
        }).then(result => {
            setCards(result.cards)
            setOfflineNote(result.offline)
        }).catch(() => {
            setCards(mergeCards([], mine))
            setOfflineNote(true)
        })
        fetchOnlineWorlds().then(dir => {
            setOnlineCards(dir.offline ? [] : dir.worlds.map(world => asCard(world, { creator: world.creator || 'Traveler' })))
            if (!dir.offline) setOfflineNote(false)
        }).catch(() => setOnlineCards([]))
    }, [props.open, props.wdl])

    if (!props.open) return null

    const current = props.current
    const share = current == null ? null : shareUrlFor(current)
    const shown = tab === 'featured' || tab === 'popular' || tab === 'new' ? sortWorldCards(cards, tab) : cards

    async function copy(text: string): Promise<void> {
        try {
            await navigator.clipboard.writeText(text)
            setToast('Copied')
        } catch (err) {
            setToast('Copy failed')
        }
        window.setTimeout(() => setToast(''), 1600)
    }

    async function generateWdl(): Promise<void> {
        const idea = prompt.trim() || name.trim() || biome
        try {
            const response = await fetch(imagineWorldApiUrl(), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ idea, format: 'wdl', wdl: true }),
            })
            const data = await response.json()
            if (data && data.wdl) {
                const next = parseWdl(data.wdl).wdl
                setEditor(serializeWdl(next))
                props.onWdl(next)
                setToast(data.notice || (data.mock ? 'Offline WDL ready' : 'WDL generated'))
                return
            }
        } catch (err) {
            // Fall through to the local seed.
        }
        const next = proceduralWdl({ name, biome: biome.toLowerCase(), prompt: idea })
        setEditor(serializeWdl(next))
        props.onWdl(next)
        setToast('The creator is offline. Playing a local WDL world.')
    }

    async function generateAsset(): Promise<void> {
        const idea = prompt.trim() || name.trim() || 'world banner'
        try {
            const response = await fetch('/api/imagine', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ idea, format: 'asset', asset: true }),
            })
            const data = await response.json()
            if (data && data.asset && data.asset.dataUrl) {
                props.onAsset(data.asset)
                setToast(data.notice || 'Asset ready')
                return
            }
        } catch (err) {
            // Local canvas fallback.
        }
        props.onAsset({
            id: 'ai-fallback',
            name: 'Local asset',
            kind: 'sprite',
            mimeType: 'image/png',
            source: 'ai',
            attachTo: 'sign',
            dataUrl: proceduralAssetDataUrl(idea),
        })
        setToast('The creator is offline. Using a local asset.')
    }

    function onFile(file: File | null): void {
        setAssetError('')
        if (file == null) return
        const check = validateWorldAsset(file)
        if (!check.ok) {
            setToast('')
            setAssetError(check.error || 'That file is not allowed.')
            return
        }
        const reader = new FileReader()
        reader.onload = () => {
            props.onAsset({
                id: 'up-' + Date.now().toString(16),
                name: file.name.slice(0, 40),
                kind: check.kind || 'texture',
                mimeType: (check.mimeType || 'image/png') as WdlV1['assets'][number]['mimeType'],
                source: 'upload',
                dataUrl: String(reader.result || ''),
                sizeBytes: file.size,
            })
            setToast('Asset stored')
        }
        reader.readAsDataURL(file)
    }

    function playCard(card: WorldCard): void {
        recordVisit(card.id)
        const owned = saved.filter(world => world.id === card.id || world.code === card.code)[0]
        if (owned != null) {
            props.onPlay(owned, specFromSaved(owned))
            return
        }
        const world = createLocalWorld({ name: card.name, biome: card.biome, seed: hashSeed(card.id) })
        props.onPlay(world, specFromSaved(world))
    }

    function refreshCards(): void {
        setCards(mergeCards([], listSavedWorlds()))
    }

    return <Scrim data-worlds-hub data-game-ui onPointerDown={event => event.stopPropagation()}>
        <Sheet role="dialog" aria-label="Worlds">
            <Head>
                <Title>Worlds</Title>
                <Close type="button" data-worlds-hub-close onClick={props.onClose}>Close</Close>
            </Head>
            <Tabs>
                {TABS.map(id => (
                    <TabBtn
                        key={id}
                        type="button"
                        data-worlds-tab={id}
                        data-worlds-sort={id === 'featured' || id === 'popular' || id === 'new' ? id : undefined}
                        $on={tab === id}
                        onClick={() => setTab(id)}
                    >{tabLabel(id)}</TabBtn>
                ))}
            </Tabs>
            {(tab === 'featured' || tab === 'popular' || tab === 'new') && <Section data-worlds-cards={tab}>
                {offlineNote && <Note data-worlds-offline-note>Online directory activates when a server is configured. Saved worlds still work offline.</Note>}
                {shown.map(card => (
                    <WorldCardView
                        key={card.id}
                        card={card}
                        liked={card.liked === true || isLiked(card.id)}
                        editing={editingId === card.id}
                        onLike={() => { toggleLike(card.id); refreshCards() }}
                        onPlay={() => playCard(card)}
                        onEdit={() => {
                            setEditingId(card.id)
                            setTab('wdl')
                        }}
                    />
                ))}
            </Section>}
            {tab === 'friends' && <Section data-friends-list>
                {(!onlineReady || joinNote !== '') && <Note data-online-coming-soon>{joinNote || COMING_SOON}</Note>}
                {friends.length === 0 && <Note>No friends yet. Add someone from world chat.</Note>}
                {friends.map(friend => (
                    <Card key={friend.id} data-friend={friend.id}>
                        <strong>{friend.name}</strong>
                        <span data-friend-status>{friend.worldName || friend.worldId || 'In a world'} · {onlineReady && friend.online ? 'online' : 'offline'}</span>
                        <Primary
                            type="button"
                            data-join-friend={friend.id}
                            onClick={() => {
                                const result = joinFriend(friend, { backend: onlineReady })
                                if (!result.online) {
                                    setJoinNote(result.note || COMING_SOON)
                                    return
                                }
                                if (result.worldId) props.onJoinRef(result.worldId)
                            }}
                        >Join Friend</Primary>
                    </Card>
                ))}
            </Section>}
            {tab === 'create' && <Section data-worlds-create>
                <Label>World name</Label>
                <Field data-worlds-name value={name} onChange={event => setName(event.target.value)} />
                <Label>Biome</Label>
                <Row>
                    {BIOMES.map(item => (
                        <Chip key={item} type="button" data-worlds-biome={item.toLowerCase()} $on={biome === item} onClick={() => setBiome(item)}>{item}</Chip>
                    ))}
                </Row>
                <Label>AI prompt / seed (optional)</Label>
                <Field data-worlds-prompt value={prompt} onChange={event => setPrompt(event.target.value)} placeholder="misty fishing village" />
                <Primary
                    type="button"
                    data-worlds-create-play
                    onClick={() => {
                        const world = createLocalWorld({ name, biome: biome.toLowerCase(), prompt })
                        props.onPlay(world, specFromSaved(world))
                    }}
                >Create & Play</Primary>
                <Ghost type="button" data-worlds-generate-wdl onClick={() => { generateWdl() }}>Generate World (WDL)</Ghost>
                {props.onCustomize && <Ghost type="button" data-worlds-customize onClick={() => props.onCustomize && props.onCustomize()}>Customize look</Ghost>}
            </Section>}
            {tab === 'share' && <Section data-worlds-share>
                {share == null && <Note>Create or join a world first.</Note>}
                {share != null && <>
                    <Label>Share URL</Label>
                    <Mono data-worlds-share-url>{share.url}</Mono>
                    <Label>World code</Label>
                    <Mono data-worlds-share-code>{share.code}</Mono>
                    <Primary type="button" data-worlds-copy onClick={() => copy(share.url + '  ' + share.code)}>Copy</Primary>
                </>}
            </Section>}
            {tab === 'browse' && <Section data-worlds-browse>
                {offlineNote && <Note data-worlds-offline-note>Online directory activates when a server is configured. Saved worlds still work offline.</Note>}
                {(onlineCards.length > 0 ? onlineCards : cards).map(card => (
                    <WorldCardView
                        key={card.id}
                        card={card}
                        liked={card.liked === true || isLiked(card.id)}
                        editing={editingId === card.id}
                        onLike={() => { toggleLike(card.id); refreshCards() }}
                        onPlay={() => playCard(card)}
                        onEdit={() => {
                            setEditingId(card.id)
                            setTab('wdl')
                        }}
                    />
                ))}
                {saved.map(world => (
                    <Card key={'saved-' + world.id} data-worlds-saved={world.id} data-world-card={world.id}>
                        <WorldThumb wdl={world.wdl} label={world.name} />
                        <strong>{world.name}</strong>
                        <span>{world.biome} · {world.code}</span>
                        <Primary type="button" onClick={() => props.onPlay(world, specFromSaved(world))}>Join</Primary>
                    </Card>
                ))}
                {saved.length === 0 && onlineCards.length === 0 && cards.length === 0 && <Card data-worlds-saved="local-meadow" data-world-card="local-meadow">
                    <WorldThumb wdl={props.wdl} label={props.wdl.meta && props.wdl.meta.name ? props.wdl.meta.name : 'Meadow'} />
                    <strong>{props.wdl.meta && props.wdl.meta.name ? props.wdl.meta.name : 'Meadow'}</strong>
                    <span>Local world snapshot</span>
                </Card>}
                <Label>Join by Code</Label>
                <Field data-worlds-join-code value={joinCode} onChange={event => setJoinCode(event.target.value)} placeholder="MEAD-4F2A" />
                <Primary type="button" data-worlds-join-go onClick={() => props.onJoinRef(joinCode)}>Join</Primary>
            </Section>}
            {tab === 'meet' && <Section data-worlds-meet>
                {props.players.map(player => (
                    <Card key={player.id} data-worlds-player={player.id}>
                        <strong>{player.name}{player.isHost ? ' · Host' : ''}</strong>
                        <span>{player.rttMs != null ? Math.round(player.rttMs) + ' ms' : 'local'}</span>
                        {player.id !== 'local' && player.name !== 'You' && <Ghost type="button" data-add-friend={player.id} onClick={() => {
                            addFriend({ id: player.id, name: player.name, worldId: current == null ? '' : current.id, worldName: current == null ? '' : current.name })
                            setFriends(listFriends())
                            setToast('Friend added')
                        }}>Add friend</Ghost>}
                    </Card>
                ))}
                <Row>
                    {['Wave', 'Follow me', 'Nice!'].map(label => (
                        <Chip key={label} type="button" data-worlds-emote={label} onClick={() => props.onEmote(label === 'Wave' ? '/e wave' : label)}>{label}</Chip>
                    ))}
                </Row>
            </Section>}
            {tab === 'wdl' && <Section data-worlds-wdl>
                <Status data-wdl-status $ok={parsed.ok}>{parsed.ok ? 'WDL v1 looks good' : parsed.errors.join(' ')}</Status>
                <Editor data-wdl-editor value={editor} onChange={event => setEditor(event.target.value)} spellCheck={false} />
                <Row>
                    <Primary type="button" data-wdl-apply disabled={!parsed.ok} onClick={() => {
                        const next = parseWdl(editor)
                        if (!next.ok) return
                        props.onWdl(next.wdl)
                        setToast('WDL applied')
                    }}>Apply WDL</Primary>
                    <Ghost type="button" data-wdl-import onClick={() => {
                        const next = parseWdl(editor)
                        setEditor(serializeWdl(next.wdl))
                    }}>Import JSON</Ghost>
                    <Ghost type="button" data-wdl-export onClick={() => copy(serializeWdl(parsed.wdl))}>Export / Copy WDL</Ghost>
                </Row>
            </Section>}
            {tab === 'assets' && <Section data-worlds-assets>
                <Label>Upload PNG, JPEG, WebP (2 MB) or GLB/GLTF (5 MB)</Label>
                <input data-worlds-asset-input type="file" accept=".png,.jpg,.jpeg,.webp,.glb,.gltf,image/png,image/jpeg,image/webp,model/gltf-binary,model/gltf+json" onChange={event => onFile(event.target.files && event.target.files[0])} />
                {assetError && <Note data-worlds-asset-error>{assetError}</Note>}
                <Ghost type="button" data-worlds-generate-asset onClick={() => { generateAsset() }}>Generate Asset</Ghost>
                <Row>
                    {(['prop', 'sign', 'sky', 'terrain'] as const).map(target => (
                        <Chip key={target} type="button" data-worlds-attach={target} onClick={() => {
                            const assets = props.wdl.assets.slice()
                            if (assets.length === 0) return
                            assets[assets.length - 1] = Object.assign({}, assets[assets.length - 1], { attachTo: target })
                            props.onWdl(Object.assign({}, props.wdl, { assets }))
                        }}>{target}</Chip>
                    ))}
                </Row>
            </Section>}
            {toast !== '' && <Toast data-worlds-toast>{toast}</Toast>}
        </Sheet>
    </Scrim>
}

function WorldCardView(props: {
    card: WorldCard
    liked: boolean
    editing: boolean
    onLike: () => void
    onPlay: () => void
    onEdit: () => void
}): JSX.Element {
    const card = props.card
    return <Card data-world-card={card.id} data-worlds-online={card.id} data-worlds-saved={card.owned ? card.id : undefined}>
        <CardTop>
            <WorldThumb wdl={proceduralWdl({ name: card.name, biome: card.biome, seed: hashSeed(card.id) })} label={card.name} />
            <div>
                <strong>{card.name}</strong>
                <Meta data-world-card-meta>
                    {card.creator} · <span data-world-visits>{card.visits}</span> visits · <span data-world-likes>{card.likes}</span> likes · {card.players} playing
                </Meta>
            </div>
        </CardTop>
        <Row>
            <Primary type="button" data-worlds-join={card.id} data-world-play={card.id} onClick={props.onPlay}>Play</Primary>
            <Ghost type="button" data-world-edit={card.id} onClick={props.onEdit}>Edit</Ghost>
            <Ghost type="button" data-world-like={card.id} onClick={props.onLike}>{props.liked ? 'Liked' : 'Like'}</Ghost>
        </Row>
    </Card>
}

function hashSeed(text: string): number {
    let hash = 2166136261
    for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i)
        hash = Math.imul(hash, 16777619)
    }
    return hash >>> 0
}

export function worldsHubValidate(raw: unknown): boolean {
    return validateWdl(raw).ok
}

const Scrim = styled.div`
    position: absolute;
    top: 0;
    left: 0;
    right: 96px;
    bottom: 112px;
    z-index: 12;
    background: rgba(8, 12, 16, 0.35);
    pointer-events: auto;
    display: flex;
    align-items: flex-end;
    justify-content: center;
`

const Sheet = styled.div`
    width: min(420px, calc(100% - 112px));
    max-height: 62vh;
    margin: 0 100px 168px 12px;
    overflow: auto;
    border-radius: 18px;
    background: rgba(18, 22, 26, 0.94);
    border: 1px solid rgba(255, 255, 255, 0.16);
    color: #f7f1e4;
    padding: 12px;
`

const Head = styled.div`
    display: flex;
    justify-content: space-between;
    align-items: center;
`

const Title = styled.div`
    font-size: 18px;
    font-weight: 800;
`

const Close = styled.button`
    min-width: 44px;
    min-height: 44px;
    border: 0;
    background: transparent;
    color: #f7f1e4;
    font: inherit;
    font-weight: 700;
`

const Tabs = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin: 8px 0;
`

const TabBtn = styled.button<{ $on: boolean }>`
    min-height: 44px;
    padding: 0 10px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: ${p => p.$on ? 'rgba(246, 224, 94, 0.18)' : 'transparent'};
    color: #f7f1e4;
    font: inherit;
    font-size: 12px;
    font-weight: 750;
`

const Section = styled.div`
    display: flex;
    flex-direction: column;
    gap: 8px;
`

const Label = styled.div`
    font-size: 12px;
    font-weight: 700;
    opacity: 0.85;
`

const Field = styled.input`
    min-height: 44px;
    border-radius: 12px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: rgba(8, 12, 16, 0.45);
    color: #f7f1e4;
    font: inherit;
    padding: 0 10px;
`

const Row = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
`

const Chip = styled.button<{ $on?: boolean }>`
    min-height: 44px;
    padding: 0 10px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: ${p => p.$on ? 'rgba(246, 224, 94, 0.18)' : 'rgba(255, 255, 255, 0.06)'};
    color: #f7f1e4;
    font: inherit;
    font-size: 12px;
    font-weight: 700;
`

const Primary = styled.button`
    min-width: 44px;
    min-height: 44px;
    padding: 0 10px;
    border-radius: 12px;
    border: 1px solid rgba(246, 224, 94, 0.55);
    background: rgba(246, 224, 94, 0.18);
    color: #fff5d6;
    font: inherit;
    font-weight: 800;
`

const Ghost = styled.button`
    min-width: 44px;
    min-height: 44px;
    border-radius: 12px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: transparent;
    color: #f7f1e4;
    font: inherit;
    font-weight: 700;
`

const Note = styled.div`
    font-size: 12px;
    line-height: 1.35;
`

const Mono = styled.div`
    font-size: 12px;
    word-break: break-all;
`

const Card = styled.div`
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px;
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.05);
    font-size: 12px;
`

const CardTop = styled.div`
    display: flex;
    gap: 8px;
    align-items: center;
`

const Swatch = styled.div`
    width: 44px;
    height: 44px;
    border-radius: 10px;
    flex: 0 0 44px;
    border: 1px solid rgba(255, 255, 255, 0.16);
`

const Meta = styled.div`
    font-size: 11px;
    opacity: 0.85;
`

const Status = styled.div<{ $ok: boolean }>`
    font-size: 12px;
    color: ${p => p.$ok ? '#9ae6b4' : '#feb2b2'};
`

const Editor = styled.textarea`
    min-height: 180px;
    border-radius: 12px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: rgba(8, 12, 16, 0.55);
    color: #f7f1e4;
    font: 12px/1.35 ui-monospace, SFMono-Regular, Menlo, monospace;
    padding: 8px;
`

const Toast = styled.div`
    margin-top: 8px;
    font-size: 12px;
    font-weight: 800;
    color: #f6e05e;
`
