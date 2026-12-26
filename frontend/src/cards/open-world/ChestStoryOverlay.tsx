import React, { useEffect } from 'react'
import styled from 'styled-components'
import { BAG_GUTTER, TOUCH_MIN } from './layout'
import { ChestStoryState } from './faust-chest-story'

type Props = {
    story: ChestStoryState
    touch: boolean
    onChoice: (index: number) => void
    onContinue: () => void
    onSkip: () => void
    onClose: () => void
}

export default function ChestStoryOverlay(props: Props): JSX.Element {
    const story = props.story
    const lootBeat = story.kind === 'loot'
    const choiceBeat = story.kind === 'choice' && story.choices.length > 0

    useEffect(() => {
        function onKey(event: KeyboardEvent): void {
            if (event.repeat) return
            if (event.code === 'Escape') {
                event.preventDefault()
                if (lootBeat) props.onClose()
                else props.onSkip()
                return
            }
            if (event.code === 'Enter' || event.code === 'Space') {
                event.preventDefault()
                if (lootBeat) props.onClose()
                else if (choiceBeat) props.onChoice(0)
                else props.onContinue()
            }
        }
        window.addEventListener('keydown', onKey, true)
        return () => window.removeEventListener('keydown', onKey, true)
    }, [choiceBeat, lootBeat, props])

    return <Scrim data-chest-story data-game-ui data-control="chest-story" $touch={props.touch}>
        <Parchment role="dialog" aria-label={story.title}>
            <Kicker>A scholar's chest</Kicker>
            <Title data-chest-story-title>{story.title}</Title>
            <Beat data-chest-story-beat>{'Beat ' + (story.beatIndex + 1) + ' of ' + story.beatCount}</Beat>
            {story.stage !== '' && <Stage>{story.stage}</Stage>}
            <Line data-chest-story-text>{story.text}</Line>
            {lootBeat && story.lootLine !== '' && <Loot data-chest-story-loot>{story.lootLine}</Loot>}
            <Actions>
                {choiceBeat && story.choices.map((choice, index) =>
                    <Choice
                        key={choice.id}
                        type="button"
                        data-chest-story-choice={index}
                        data-control="chest-story-choice"
                        onPointerDown={(event) => {
                            event.stopPropagation()
                            event.preventDefault()
                            props.onChoice(index)
                        }}
                    >{choice.label}</Choice>
                )}
                {!choiceBeat && !lootBeat && <Choice
                    type="button"
                    data-chest-story-continue
                    data-control="chest-story-continue"
                    onPointerDown={(event) => {
                        event.stopPropagation()
                        event.preventDefault()
                        props.onContinue()
                    }}
                >Continue</Choice>}
                {lootBeat && <Choice
                    type="button"
                    data-chest-story-continue
                    data-control="chest-story-claim"
                    onPointerDown={(event) => {
                        event.stopPropagation()
                        event.preventDefault()
                        props.onClose()
                    }}
                >Claim & Close</Choice>}
                {!lootBeat && <Skip
                    type="button"
                    data-chest-story-skip
                    data-control="chest-story-skip"
                    onPointerDown={(event) => {
                        event.stopPropagation()
                        event.preventDefault()
                        props.onSkip()
                    }}
                >Skip</Skip>}
            </Actions>
        </Parchment>
    </Scrim>
}

const Scrim = styled.div<{ $touch: boolean }>`
    position: absolute;
    z-index: 120;
    inset: 0;
    display: flex;
    align-items: ${p => p.$touch ? 'flex-end' : 'center'};
    justify-content: center;
    padding: ${p => p.$touch ? '12px ' + BAG_GUTTER + 'px 168px 12px' : '24px ' + BAG_GUTTER + 'px 24px 16px'};
    box-sizing: border-box;
    pointer-events: none;
    background: radial-gradient(ellipse at 50% 40%, rgba(48, 28, 12, 0.18), rgba(12, 8, 6, 0.42));
`

const Parchment = styled.div`
    pointer-events: auto;
    width: min(420px, 100%);
    max-height: min(62vh, 420px);
    overflow: auto;
    box-sizing: border-box;
    padding: 14px 14px 12px;
    border-radius: 16px;
    border: 1px solid rgba(168, 122, 58, 0.55);
    background:
        linear-gradient(180deg, rgba(255, 244, 214, 0.97), rgba(236, 214, 168, 0.96));
    box-shadow: 0 10px 28px rgba(40, 22, 8, 0.35), inset 0 0 0 1px rgba(255, 248, 230, 0.7);
    color: #3a2a18;
`

const Kicker = styled.div`
    font-size: 11px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #8a6232;
    font-weight: 700;
`

const Title = styled.h2`
    margin: 4px 0 2px;
    font-size: 20px;
    line-height: 1.2;
    color: #4a3014;
`

const Beat = styled.div`
    font-size: 12px;
    color: #7a5a32;
    margin-bottom: 8px;
`

const Stage = styled.p`
    margin: 0 0 8px;
    font-size: 13px;
    font-style: italic;
    color: #6a4a28;
`

const Line = styled.p`
    margin: 0 0 10px;
    font-size: 15px;
    line-height: 1.4;
    color: #2c2116;
`

const Loot = styled.div`
    margin: 0 0 10px;
    padding: 8px 10px;
    border-radius: 10px;
    background: rgba(215, 177, 90, 0.28);
    border: 1px solid rgba(168, 122, 58, 0.4);
    font-weight: 750;
    color: #4a3014;
`

const Actions = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
`

const Choice = styled.button`
    min-width: ${TOUCH_MIN}px;
    min-height: ${TOUCH_MIN}px;
    padding: 8px 12px;
    border-radius: 12px;
    border: 1px solid rgba(122, 82, 32, 0.45);
    background: #6b4a22;
    color: #fff6e4;
    font: inherit;
    font-size: 14px;
    font-weight: 700;
    touch-action: manipulation;
`

const Skip = styled.button`
    min-width: ${TOUCH_MIN}px;
    min-height: ${TOUCH_MIN}px;
    padding: 8px 12px;
    border-radius: 12px;
    border: 1px solid rgba(122, 82, 32, 0.35);
    background: rgba(255, 248, 230, 0.7);
    color: #4a3014;
    font: inherit;
    font-size: 14px;
    font-weight: 700;
    touch-action: manipulation;
`
