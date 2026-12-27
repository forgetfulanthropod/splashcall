import React, { useEffect, useRef, useState } from 'react'
import styled from 'styled-components'
import { useAppContext } from '../context'
import { allDefaultSettings, CardId } from '../constants'

import TentaclesPng from 'assets/cards/Tentacles-200.png'
import FallingSandPng from 'assets/cards/FallingSand-200.png'
import DoodlePng from 'assets/cards/Doodle-200.png'
import FluidSimulationPng from 'assets/cards/FluidSimulation-200.png'
import SnowflakePng from 'assets/cards/Snowflake-200.png'
import MazePng from 'assets/cards/Maze-200.png'
import PhotoStackPng from 'assets/cards/PhotoStack-200.png'
import VoiceVisualizerPng from 'assets/cards/VoiceVisualizer-200.png'
import FlatWavesPng from 'assets/cards/FlatWaves-200.png'
import ChessPng from 'assets/cards/Chess-200.png'
import CheckersPng from 'assets/cards/Checkers-200.png'
import BouncyBallsPng from 'assets/cards/BouncyBalls-200.png'
import OpenWorldPng from 'assets/cards/OpenWorld-200.png'
import { cardCreatorPreviewSrc } from '../cards/card-creator/preview'
import { voiceLooperPreviewSrc } from '../cards/voice-looper/preview'
import CreatedThumb from '../cards/card-creator/CreatedThumb'
import { removeCreatedCard, removeCreatedCards, setActiveCreated, peekUndo, undoLastDelete, useCreatedState } from '../cards/card-creator/store'

const Root = styled.div`
    // white-space: nowrap;
    overflow-x: auto;
    padding-bottom: 9px;
    text-align: right;
    color: #666;
    &::-webkit-scrollbar {
        display: none;
    }
`

const FilterRow = styled.div`
    display: flex;
    flex-wrap: nowrap;
    justify-content: flex-end;
    gap: 6px;
    overflow-x: auto;
    padding: 6px 0 2px;
    &::-webkit-scrollbar {
        display: none;
    }
`

const Filter = styled.span<{ isSelected: boolean }>`
    flex: 0 0 auto;
    background: ${p => p.isSelected ? '#FFCD70' : '#e0e5ec'};
    color: ${p => p.isSelected ? '#3a2712' : '#445'};
    font-size: 13px;
    font-weight: ${p => p.isSelected ? 700 : 600};
    margin: 0;
    display: inline-block;
    height: 30px;
    line-height: 30px;
    border-radius: 999px;
    padding: 0 9px;
    white-space: nowrap;
    box-shadow: ${p => p.isSelected
        ? 'inset 0 0 0 2px #c4892a'
        : '0.15rem 0.15rem 0.3rem rgb(195 193 198 / 90%), -0.1rem -0.1rem 0.25rem #fff'};
`

const CardPreviewsContainer = styled.div`
    display: flex;
    align-items: flex-end;
    overflow-x: auto;
    padding-bottom: 12px;
    margin-left: -1px;
    border-radius: 12px;
    background-image: linear-gradient(to right, #DFE5EC, #DFE5EC),
    linear-gradient(to right, #DFE5EC, #DFE5EC),
    linear-gradient(to right, rgba(100, 100, 100, 0.25), rgba(223, 229, 236, 0)),
    linear-gradient(to left, rgba(100, 100, 100, 0.25), rgba(223, 229, 236, 0));
    background-position: left center, right center, left center, right center;
    background-repeat: no-repeat;
    background-color: #DFE5EC;
    background-size: 30px;
    background-attachment: local, local, scroll, scroll;
`

const CardTile = styled.button<{ isSelected: boolean }>`
    flex: 0 0 auto;
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 76px;
    margin: 8px 4px 0;
    padding: 0;
    border: none;
    background: transparent;
    color: #445;
    font: inherit;
    cursor: pointer;
    img {
        width: 60px;
        height: 120px;
        box-sizing: content-box;
        border-radius: 3px;
        box-shadow: 0.3rem 0.3rem 0.5rem rgb(195 193 198 / 90%), -0.2rem -0.2rem 0.4rem #fff;
        padding: 8px;
        background: #e7eef3;
        ${p => p.isSelected && 'box-shadow: inset 0.2rem 0.2rem 0.5rem rgb(195 193 198 / 90%), inset -0.2rem -0.2rem 0.5rem #fff;'}
    }
`

const CardTitle = styled.span`
    display: block;
    margin-top: 4px;
    max-width: 72px;
    min-height: 2.3em;
    font-size: 10px;
    line-height: 1.15;
    font-weight: 700;
    text-align: center;
    color: #334;
`

const CardSubtitle = styled.span`
    display: block;
    margin-top: 1px;
    max-width: 72px;
    min-height: 2.2em;
    font-size: 9px;
    line-height: 1.15;
    text-align: center;
    color: #667;
`


const EmptyMine = styled.div`
    margin: 8px;
    min-width: 140px;
    height: 120px;
    box-sizing: content-box;
    padding: 8px;
    border-radius: 3px;
    display: flex;
    align-items: center;
    text-align: left;
    font-size: 13px;
    line-height: 1.35;
    color: #556;
`

export default function TextureSwitcher(): JSX.Element {
    const { settings: { id: cardId }, setSettings, allSettings } = useAppContext()
    const created = useCreatedState()
    const [category, setCategory] = useState<Category>(undefined)
    const [undoTick, setUndoTick] = useState(0)
    const seen = useRef(created.cards.length)

    useEffect(() => {
        if (created.cards.length > seen.current) setCategory('mine')
        seen.current = created.cards.length
    }, [created.cards.length])

    const CardPreviews: Record<CardId, string> = {
        Tentacles: TentaclesPng,
        FallingSand: FallingSandPng,
        Doodle: DoodlePng,
        FluidSimulation: FluidSimulationPng,
        Snowflake: SnowflakePng,
        Maze: MazePng,
        PhotoStack: PhotoStackPng,
        VoiceVisualizer: VoiceVisualizerPng,
        FlatWaves: FlatWavesPng,
        Chess: ChessPng,
        Checkers: CheckersPng,
        BouncyBalls: BouncyBallsPng,
        OpenWorld: OpenWorldPng,
        CardCreator: cardCreatorPreviewSrc,
        VoiceLooper: voiceLooperPreviewSrc,
    }

    const cardTitles: Record<CardId, string> = {
        Tentacles: 'Jellyfish',
        FallingSand: 'Falling Sand',
        Doodle: 'Doodle',
        FluidSimulation: 'Fluid Paint',
        Snowflake: 'Snowflake',
        Maze: 'Maze',
        PhotoStack: 'Photo Stack',
        VoiceVisualizer: 'Voice Waves',
        FlatWaves: 'Ocean Waves',
        Chess: 'Chess',
        Checkers: 'Checkers',
        BouncyBalls: 'Bouncy Balls',
        OpenWorld: 'Open World',
        CardCreator: 'Card Creator',
        VoiceLooper: 'Voice Looper',
    }

    const cardSubtitles: Record<CardId, string> = {
        Tentacles: 'Swim and bump',
        FallingSand: 'Pour and pile',
        Doodle: 'Draw together',
        FluidSimulation: 'Swirl colors',
        Snowflake: 'Draw a flake',
        Maze: 'Drag to escape',
        PhotoStack: 'Flip pictures',
        VoiceVisualizer: 'See your voice',
        FlatWaves: 'Watch the tide',
        Chess: 'Play a match',
        Checkers: 'Jump and crown',
        BouncyBalls: 'Tap to bounce',
        OpenWorld: 'Walk and explore',
        CardCreator: 'Invent a toy',
        VoiceLooper: 'Record and layer',
    }

    type Category = 'texture' | 'creator' | 'game' | 'mine'
    const categoryLabels: Record<Category, string> = {
        texture: 'Backgrounds',
        creator: 'Make',
        game: 'Games',
        mine: 'My cards',
    }
    const TextureTags: Record<CardId, Category[]> = {
        Tentacles: ['game', 'texture'],
        FallingSand: ['game', 'texture'],
        Doodle: ['creator'],
        FluidSimulation: ['texture'],
        Snowflake: ['creator'],
        Maze: ['game'],
        PhotoStack: ['creator'],
        VoiceVisualizer: ['texture'],
        FlatWaves: ['texture'],
        Chess: ['game'],
        Checkers: ['game'],
        BouncyBalls: ['texture'],
        OpenWorld: ['game'],
        CardCreator: ['creator'],
        VoiceLooper: ['creator'],
    }

    const categories: Category[] = ['texture', 'creator', 'game']

    const hidden: CardId[] = ['VoiceVisualizer']

    const showBuiltIns = category !== 'mine'
    const mineCards = category === 'mine' ? created.cards.slice().reverse() : []
    const gameIds = created.cards.filter(card => card.kind === 'game').map(card => card.id)
    const canUndo = undoTick >= 0 && peekUndo().length > 0

    return <Root>
        <CardPreviewsContainer>
            {showBuiltIns && Object.entries(CardPreviews)
                .filter(([id]) => !hidden.includes(id as CardId))
                .filter(([id]) => category == null || TextureTags[id].includes(category))
                .map(([id, path]) =>
                    <CardTile
                        type="button"
                        id={id}
                        key={id}
                        aria-label={cardTitles[id] + ': ' + cardSubtitles[id]}
                        title={cardTitles[id] + ' — ' + cardSubtitles[id]}
                        onClick={() => {
                            setActiveCreated(null)
                            const stored = allSettings[id]
                            setSettings(stored != null ? stored : allDefaultSettings[id])
                        }}
                        isSelected={created.activeId == null && id === cardId}
                    >
                        <img width={60} height={120} src={path} alt="" />
                        <CardTitle>{cardTitles[id]}</CardTitle>
                        <CardSubtitle>{cardSubtitles[id]}</CardSubtitle>
                    </CardTile>
                )
            }
            {category === 'mine' && mineCards.length === 0 &&
                <EmptyMine>Nothing in My cards yet. Create a card, then tap the red × to throw a bad one away.</EmptyMine>
            }
            {mineCards.map((card, index) =>
                <CreatedThumb
                    key={card.id}
                    card={card}
                    selected={card.id === created.activeId}
                    wiggling={false}
                    confirming={false}
                    delay={index * 0.04}
                    onOpen={() => setActiveCreated(card.id)}
                    onLongPress={() => undefined}
                    onArmDelete={() => undefined}
                    onConfirmDelete={() => {
                        removeCreatedCard(card.id)
                        setUndoTick(tick => tick + 1)
                    }}
                />
            )}
        </CardPreviewsContainer>
        <FilterRow>
            {categories.map(c =>
                <Filter key={c}
                    role="button"
                    aria-pressed={category === c}
                    onClick={() => setCategory(prev => prev === c ? undefined : c)}
                    isSelected={category === c}>
                    {categoryLabels[c]}
                </Filter>)
            }
            <Filter
                id="MineFilter"
                role="button"
                aria-pressed={category === 'mine'}
                onClick={() => setCategory(prev => prev === 'mine' ? undefined : 'mine')}
                isSelected={category === 'mine'}
            >
                {categoryLabels.mine}{created.cards.length > 0 ? ' ' + created.cards.length : ''}
            </Filter>
            {category === 'mine' && gameIds.length > 0 && <Filter
                id="ClearGames"
                onClick={(event) => {
                    event.stopPropagation()
                    removeCreatedCards(gameIds)
                    setUndoTick(tick => tick + 1)
                }}
                isSelected={false}
            >
                delete games
            </Filter>}
            {canUndo && <Filter
                id="UndoDelete"
                onClick={(event) => {
                    event.stopPropagation()
                    undoLastDelete()
                    setUndoTick(tick => tick + 1)
                }}
                isSelected={false}
            >
                undo
            </Filter>}
        </FilterRow>
    </Root >
}
