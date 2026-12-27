import React, { Suspense, useState } from 'react'
import { useAppContext } from './context'
import { CardId } from './constants'
import Doodle from './cards/doodle/Doodle'
import FlatWaves from './cards/FlatWaves'
import FluidSimulation from './cards/fluid-simulation/FluidSimulation'
import Maze from './cards/Maze'
import Chess from './cards/Chess'
import Checkers from './cards/Checkers'
import Loader from './Loader'
import Snowflake from './cards/Snowflake'
import Tentacles from './cards/tentacles/Tentacles'
import PhotoStack from './cards/PhotoStack'
import ErrorBoundary from './ErrorBoundary'
import CardCreator from './cards/card-creator/CardCreator'
import CreatedCardView from './cards/card-creator/CreatedCardView'
import { useCreatedState } from './cards/card-creator/store'

const BouncyBalls = React.lazy(() => import('./cards/BouncyBalls'))
const FallingSand = React.lazy(() => import('./cards/falling-sand/FallingSand'))
const VoiceVisualizer = React.lazy(() => import('./cards/VoiceVisualizer'))
const OpenWorld = React.lazy(() => import('./cards/open-world/OpenWorld'))
const VoiceLooper = React.lazy(() => import('./cards/voice-looper/VoiceLooper'))

export const nameToCard: Record<CardId, React.FC> = {
    BouncyBalls,
    Doodle,
    FallingSand,
    Chess,
    Checkers,
    FlatWaves,
    FluidSimulation,
    Maze,
    Snowflake,
    PhotoStack,
    VoiceVisualizer,
    Tentacles,
    OpenWorld,
    CardCreator,
    VoiceLooper,
}

export default function CardManager(): JSX.Element {
    const { reload$, settings: { id }, aspect: { screenInfo } } = useAppContext()
    const created = useCreatedState()
    const foundCard = created.activeId == null
        ? undefined
        : created.cards.find(card => card.id === created.activeId)
    const activeCard = foundCard === undefined ? null : foundCard
    const Card = nameToCard[id]

    const [shown, triggerReload] = useReload()

    reload$.useSubscription(() => {
        triggerReload()
    })

    return <Suspense fallback={<Loader />}>
        {shown && screenInfo != null
            ?
            <ErrorBoundary key={activeCard != null ? activeCard.id : id} message="Card has crashed. Tap Games to pick another.">
                {activeCard != null ? <CreatedCardView key={activeCard.id} card={activeCard} /> : <Card />}
            </ErrorBoundary>
            :
            <Loader />}
    </Suspense>
}

function useReload(): [boolean, () => void] {
    const [shown, setShown] = useState(true)
    function triggerReload() {
        setShown(false)
        setTimeout(() => setShown(true), 100)
    }
    return [shown, triggerReload]
}
