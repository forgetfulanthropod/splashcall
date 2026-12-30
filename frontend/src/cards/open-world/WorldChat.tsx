import React, { useState } from 'react'
import styled from 'styled-components'
import { WorldChatEntry } from './world-host'
import { addFriend, isFriend } from './friends-store'

type PlayerRow = { id: string, name: string, isHost?: boolean, rttMs?: number }

type Props = {
    open: boolean
    onToggle: () => void
    messages: WorldChatEntry[]
    players: PlayerRow[]
    worldId?: string
    worldName?: string
    onSend: (text: string) => void
    onFriend?: (player: PlayerRow) => void
}

const QUICK = ['Follow me', 'Nice!']
const EMOTES = [
    { id: 'wave', label: 'Wave' },
    { id: 'dance', label: 'Dance' },
    { id: 'cheer', label: 'Cheer' },
]

export default function WorldChat(props: Props): JSX.Element {
    const [draft, setDraft] = useState('')
    const [friendTick, setFriendTick] = useState(0)
    return <>
        <ChatToggle
            type="button"
            data-world-chat-toggle
            data-game-ui
            aria-label="Chat"
            aria-expanded={props.open}
            onPointerDown={stop}
            onClick={props.onToggle}
        >Chat</ChatToggle>
        {props.open && <ChatPanel data-world-chat data-game-ui>
            <ChatHead>World chat</ChatHead>
            <PlayerList data-world-chat-players>
                {props.players.map(player => {
                    const self = player.id === 'local' || player.name === 'You'
                    const friended = !self && isFriend(player.id)
                    return <PlayerRow key={player.id + '-' + friendTick} data-world-chat-player={player.id}>
                        <span>{player.name}{player.isHost ? ' · Host' : ''}{player.rttMs != null ? ' · ' + Math.round(player.rttMs) + ' ms' : ''}</span>
                        {!self && <AddFriend
                            type="button"
                            data-add-friend={player.id}
                            onPointerDown={stop}
                            onClick={() => {
                                addFriend({
                                    id: player.id,
                                    name: player.name,
                                    worldId: props.worldId || '',
                                    worldName: props.worldName || '',
                                })
                                setFriendTick(n => n + 1)
                                props.onFriend?.(player)
                            }}
                        >{friended ? 'Friends' : 'Add friend'}</AddFriend>}
                    </PlayerRow>
                })}
            </PlayerList>
            <Feed data-world-chat-feed>
                {props.messages.length === 0 && <Empty>No messages yet.</Empty>}
                {props.messages.map(message => (
                    <FeedLine key={message.id} data-world-chat-line={message.kind}>
                        <strong>{message.name}</strong>
                        {' '}
                        {emoteLine(message)}
                    </FeedLine>
                ))}
            </Feed>
            <ChipRow>
                {EMOTES.map(emote => (
                    <Chip
                        key={emote.id}
                        type="button"
                        data-world-emote={emote.id}
                        onPointerDown={stop}
                        onClick={() => props.onSend('/e ' + emote.id)}
                    >{emote.label}</Chip>
                ))}
                {QUICK.map(label => (
                    <Chip
                        key={label}
                        type="button"
                        data-world-quick={label}
                        onPointerDown={stop}
                        onClick={() => props.onSend(label)}
                    >{label}</Chip>
                ))}
            </ChipRow>
            <Composer
                onSubmit={event => {
                    event.preventDefault()
                    const text = draft.trim()
                    if (text.length === 0) return
                    props.onSend(text)
                    setDraft('')
                }}
            >
                <ChatInput
                    data-world-chat-input
                    aria-label="World chat message"
                    placeholder="Say hi or /e wave"
                    value={draft}
                    maxLength={80}
                    onChange={event => setDraft(event.target.value)}
                    onPointerDown={stop}
                />
                <SendBtn type="submit" data-world-chat-send onPointerDown={stop}>Send</SendBtn>
            </Composer>
        </ChatPanel>}
    </>
}

function emoteLine(message: WorldChatEntry): string {
    if (message.kind !== 'emote') return message.text
    const raw = String(message.text || message.emote || 'wave').replace(/^\/e(?:mote)?\s+/i, '').trim()
    return raw.toLowerCase()
}

function stop(event: React.PointerEvent): void {
    event.stopPropagation()
}

const ChatToggle = styled.button`
    position: absolute;
    z-index: 8;
    left: 12px;
    top: 148px;
    min-width: 44px;
    min-height: 44px;
    height: 44px;
    padding: 0 12px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: rgba(18, 22, 26, 0.42);
    color: #f7f1e4;
    font: inherit;
    font-size: 13px;
    font-weight: 750;
    pointer-events: auto;
`

const ChatPanel = styled.div`
    position: absolute;
    z-index: 9;
    left: 12px;
    top: 182px;
    width: min(280px, calc(100% - 112px));
    max-height: 42vh;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px;
    border-radius: 16px;
    background: rgba(18, 22, 26, 0.78);
    border: 1px solid rgba(255, 255, 255, 0.16);
    color: #f7f1e4;
    pointer-events: auto;
`

const ChatHead = styled.div`
    font-size: 13px;
    font-weight: 800;
`

const PlayerList = styled.div`
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 11px;
    opacity: 0.9;
`

const PlayerRow = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
`

const AddFriend = styled.button`
    min-width: 44px;
    min-height: 44px;
    padding: 0 8px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    background: rgba(255, 255, 255, 0.08);
    color: #f7f1e4;
    font: inherit;
    font-size: 11px;
    font-weight: 700;
`

const Feed = styled.div`
    overflow: auto;
    max-height: 120px;
    display: flex;
    flex-direction: column;
    gap: 4px;
`

const FeedLine = styled.div`
    font-size: 12px;
    line-height: 1.3;
`

const Empty = styled.div`
    font-size: 12px;
    opacity: 0.7;
`

const ChipRow = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
`

const Chip = styled.button`
    min-height: 44px;
    padding: 0 10px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    background: rgba(255, 255, 255, 0.08);
    color: #f7f1e4;
    font: inherit;
    font-size: 12px;
    font-weight: 700;
`

const Composer = styled.form`
    display: flex;
    gap: 6px;
`

const ChatInput = styled.input`
    flex: 1;
    min-height: 44px;
    border-radius: 12px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: rgba(8, 12, 16, 0.45);
    color: #f7f1e4;
    font: inherit;
    font-size: 13px;
    padding: 0 10px;
`

const SendBtn = styled.button`
    min-width: 44px;
    min-height: 44px;
    border-radius: 12px;
    border: 1px solid rgba(246, 224, 94, 0.5);
    background: rgba(246, 224, 94, 0.16);
    color: #fff5d6;
    font: inherit;
    font-weight: 800;
`
