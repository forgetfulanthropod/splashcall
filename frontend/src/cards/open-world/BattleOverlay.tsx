import React, { useState } from 'react'
import styled, { keyframes } from 'styled-components'
import {
    ABILITIES,
    AbilityId,
    AbilityState,
    remainingCd,
    isReady,
} from './abilities'
import { AIDYN_SPELLS, AidynSpellId } from './aidyn-combat'
import { BattleState, heartsRow } from './battle'
import {
    ABILITY_DESKTOP_BOTTOM,
    ABILITY_DESKTOP_HIT,
    ABILITY_DESKTOP_LEFT,
    ABILITY_DESKTOP_VISUAL,
    ABILITY_PHONE_BOTTOM,
    ABILITY_PHONE_HIT,
    ABILITY_PHONE_LEFT,
    ABILITY_PHONE_VISUAL,
    BATTLE_PHONE_STRIKE_BOTTOM,
    BATTLE_PHONE_STRIKE_RIGHT,
    BATTLE_SIDE,
    BATTLE_STRIKE,
} from './layout'

const IDS: AbilityId[] = ['gale', 'spin', 'aegis', 'pulse']

type Props = {
    touch: boolean
    abilities: AbilityState
    battle: BattleState
    onCast: (id: AbilityId) => void
    onAction: (name: 'strike' | 'attack' | 'ranged' | 'melee' | 'magic-mode' | 'spell' | 'item' | 'guard' | 'dodge' | 'flee' | 'lock' | 'cycle', spell?: string) => void
    onTrain?: (key: string) => void
    onDismissVictory: () => void
    showLock?: boolean
}

const SPELL_IDS: AidynSpellId[] = ['fireball', 'lightning', 'air-shield', 'weakness', 'haste', 'sense-aura', 'heal']

export default function BattleOverlay(props: Props): JSX.Element {
    const battleOn = props.battle.mode === 'player-turn' || props.battle.mode === 'enemy-turn' || props.battle.mode === 'victory' || props.battle.mode === 'defeat' || props.battle.mode === 'locked' || props.battle.mode === 'flurry'
    const aidyn = props.battle.aidyn
    const playerTurn = props.battle.mode === 'player-turn' || props.battle.mode === 'locked'
    const showHearts = battleOn || props.battle.playerHp < props.battle.playerMaxHp
    const showStamina = props.abilities.stamina < 99.5 || props.battle.stamina < 99.5
    const stamina = Math.min(props.abilities.stamina, props.battle.stamina)
    const [spellOpen, setSpellOpen] = useState(false)
    const combatCue = props.battle.mode === 'enemy-turn'
        ? 'Enemy turn...'
        : props.battle.mode === 'victory'
            ? 'Victory!'
            : props.battle.mode === 'defeat'
                ? 'You fell — recover'
                : 'Your turn — Strike or cast'
    return <>
        {!battleOn && <AbilityBar
            data-abilities-bar
            data-control="abilities"
            $touch={props.touch}
        >
            {IDS.map(id => (
                <AbilityPip
                    key={id}
                    id={id}
                    touch={props.touch}
                    state={props.abilities}
                    onCast={props.onCast}
                />
            ))}
        </AbilityBar>}
        {battleOn && <ObjectiveCue data-objective-cue data-combat-cue data-game-ui>{combatCue}</ObjectiveCue>}
        {props.abilities.pulseLeft > 0 && props.abilities.pulseText !== '' &&
            <PulsePing data-pulse-ping data-game-ui>{props.abilities.pulseText}</PulsePing>}
        <AegisRim data-aegis-active={props.abilities.aegisLeft > 0 && props.abilities.aegisHits > 0 ? 'true' : 'false'} $on={props.abilities.aegisLeft > 0 && props.abilities.aegisHits > 0} />
        {battleOn && <BattleRoot
            data-battle-overlay
            data-battle-mode={props.battle.mode}
            data-battle-target={props.battle.targetId || ''}
            data-aidyn-ring-radius={aidyn == null ? '' : String(aidyn.ringRadius)}
            data-aidyn-close-combat={aidyn != null && aidyn.closeCombat ? 'true' : 'false'}
            data-aidyn-target-mode={aidyn == null ? 'melee' : aidyn.targetMode}
            data-aidyn-target-id={props.battle.targetId || ''}
            $shake={false}
            $flash={false}
        >
            <EnemyBar data-game-ui>
                <LockChevron aria-hidden="true">▼</LockChevron>
                <EnemyName data-battle-enemy-name>{props.battle.targetName || 'Foe'}</EnemyName>
                <EnemyTrack>
                    <EnemyFill
                        data-battle-enemy-hp={Math.max(0, Math.round(props.battle.enemyHp))}
                        style={{ width: Math.max(0, Math.round(props.battle.enemyHp / Math.max(1, props.battle.enemyMaxHp) * 100)) + '%' }}
                    />
                </EnemyTrack>
                <StaggerTrack>
                    <StaggerFill
                        data-battle-enemy-stagger={props.battle.stagger > 0 ? 'true' : 'false'}
                        style={{ width: Math.min(100, Math.round(props.battle.stagger / 0.7 * 100)) + '%' }}
                    />
                </StaggerTrack>
            </EnemyBar>
            {props.battle.telegraph && <Telegraph data-battle-telegraph="true" aria-hidden="true" />}
            {!props.battle.telegraph && <span data-battle-telegraph="false" hidden />}
            {showHearts && <Hearts data-battle-hearts aria-hidden="true">{heartsRow(props.battle.playerHp, props.battle.playerMaxHp)}</Hearts>}
            {aidyn != null && <HpStrip>
                <HpSeg data-aidyn-hp-end={aidyn.player.endurance}>END {aidyn.player.endurance}</HpSeg>
                <HpSeg data-aidyn-hp-sta={aidyn.player.stamina}>STA {aidyn.player.stamina}</HpSeg>
                <HpSeg data-aidyn-hp-lvl={aidyn.player.bonusHp}>LVL {aidyn.player.bonusHp}</HpSeg>
            </HpStrip>}
            {aidyn != null && <TurnOrder data-aidyn-turn-order>{(props.battle.turnOrder && props.battle.turnOrder.length > 0 ? props.battle.turnOrder : aidyn.order.map(id => id === 'player' || id === aidyn.player.id ? 'You' : ((aidyn.foes.find(foe => foe.id === id) || { name: 'Foe' }).name))).join(' → ')}</TurnOrder>}
            {aidyn != null && <Radar data-aidyn-radar aria-hidden="true">
                <RadarDot $ally $x={50} $y={50} />
                {aidyn.foes.map(foe => (
                    <RadarDot key={foe.id} $x={50 + (foe.x - aidyn.player.x) * 6} $y={50 + (foe.z - aidyn.player.z) * 6} />
                ))}
            </Radar>}
            {aidyn != null && aidyn.badges.length > 0 && <Badges data-aidyn-tactical-badges>{aidyn.badges.join(' · ')}</Badges>}
            {playerTurn && aidyn != null && <TargetBar>
                <TargetChip
                    type="button"
                    data-control="target-melee"
                    data-aidyn-target-mode="melee"
                    onPointerDown={stop}
                    onClick={() => props.onAction('melee')}
                >Melee</TargetChip>
                <TargetChip
                    type="button"
                    data-control="target-ranged"
                    data-battle-action="ranged"
                    data-aidyn-target-mode="ranged"
                    onPointerDown={stop}
                    onClick={() => props.onAction('ranged')}
                >Bow</TargetChip>
                <TargetChip
                    type="button"
                    data-control="target-magic"
                    data-aidyn-target-mode="magic"
                    onPointerDown={stop}
                    onClick={() => props.onAction('magic-mode')}
                >Magic</TargetChip>
                {aidyn.targetMode === 'ranged' && <span data-aidyn-ranged-range>{Math.round(Math.hypot((aidyn.foes.find(foe => foe.id === aidyn.targetId) || aidyn.player).x - aidyn.player.x, (aidyn.foes.find(foe => foe.id === aidyn.targetId) || aidyn.player).z - aidyn.player.z))} m</span>}
                {aidyn.targetMode === 'ranged' && aidyn.badges.indexOf('High Ground') >= 0 && <span data-aidyn-high-ground>High Ground</span>}
                {aidyn.targetMode === 'ranged' && aidyn.badges.indexOf('Cover') >= 0 && <span data-aidyn-cover>Cover</span>}
                <span data-aidyn-target-id={aidyn.targetId || ''}>{props.battle.targetName || 'Foe'}</span>
                {aidyn.foes.filter(foe => !foe.defeated).length > 1 && <TargetChip
                    type="button"
                    data-control="target-cycle"
                    data-aidyn-target-pick
                    onPointerDown={stop}
                    onClick={() => props.onAction('cycle')}
                >Next</TargetChip>}
            </TargetBar>}
            {props.battle.mode !== 'victory' && props.battle.pops.map(pop => (
                <DamagePop key={pop.id} data-damage-pop $kind={pop.kind}>{pop.text}</DamagePop>
            ))}
            {playerTurn && <CombatDock data-combat-dock $touch={props.touch}>
                <DockBtn
                    type="button"
                    data-control="battle-attack"
                    data-battle-action="attack"
                    data-combat-strike
                    onPointerDown={stop}
                    onClick={() => props.onAction(aidyn != null && aidyn.targetMode === 'ranged' ? 'ranged' : 'attack')}
                >Strike</DockBtn>
                <DockBtn
                    type="button"
                    data-control="battle-spell"
                    data-combat-spell
                    aria-expanded={spellOpen}
                    onPointerDown={stop}
                    onClick={() => setSpellOpen(open => !open)}
                >Spell</DockBtn>
                <DockBtn
                    type="button"
                    data-control="battle-guard"
                    data-battle-action="guard"
                    onPointerDown={stop}
                    onClick={() => props.onAction('guard')}
                >Guard</DockBtn>
                <DockBtn
                    type="button"
                    data-control="battle-item"
                    data-battle-action="item"
                    onPointerDown={stop}
                    onClick={() => props.onAction('item')}
                >Item</DockBtn>
            </CombatDock>}
            {playerTurn && <FleeBtn
                type="button"
                data-control="battle-flee-action"
                data-battle-action="flee"
                onPointerDown={stop}
                onClick={() => props.onAction('flee')}
            >Flee</FleeBtn>}
            {playerTurn && <SpellMenu data-spell-sheet $open={spellOpen} $touch={props.touch} aria-hidden={!spellOpen}>
                {SPELL_IDS.map(id => (
                    <SpellBtn
                        key={id}
                        type="button"
                        data-control={'spell-' + id}
                        data-battle-action="spell"
                        data-aidyn-spell={id}
                        disabled={aidyn != null && aidyn.player.stamina < AIDYN_SPELLS[id].staminaCost}
                        onPointerDown={stop}
                        onClick={() => { props.onAction('spell', id); setSpellOpen(false) }}
                    >{AIDYN_SPELLS[id].name + (id === 'fireball' || id === 'lightning' || id === 'weakness' ? ' · ' + (props.battle.targetName || 'Foe') : ' · Self')}</SpellBtn>
                ))}
            </SpellMenu>}
            {props.battle.mode === 'victory' && props.battle.victory != null && <VictoryCard
                data-victory-card
                data-game-ui
                onPointerDown={stop}
            >
                <VictoryTitle>Victory!</VictoryTitle>
                <VictoryLine>{props.battle.victory.name}</VictoryLine>
                <VictoryLine>{'+' + props.battle.victory.gems + ' Gems'}</VictoryLine>
                {props.battle.victory.xp != null && <VictoryLine>{'+' + props.battle.victory.xp + ' XP'}</VictoryLine>}
                <TrainRow data-aidyn-xp-train>
                    {['STR', 'DEX', 'END', 'STA', 'INT', 'WIL'].map(key => (
                        <SpellBtn key={key} type="button" data-control={'train-' + key} onPointerDown={stop} onClick={(event) => { event.stopPropagation(); props.onTrain && props.onTrain(key) }}>{key}</SpellBtn>
                    ))}
                </TrainRow>
                <ContinueBtn
                    type="button"
                    data-control="victory-continue"
                    data-victory-continue
                    onPointerDown={stop}
                    onClick={(event) => { event.stopPropagation(); props.onDismissVictory() }}
                >Continue</ContinueBtn>
            </VictoryCard>}
        </BattleRoot>}
        {showStamina && <StaminaRing data-stamina-ring $touch={props.touch} aria-hidden="true">
            <svg viewBox="0 0 36 36">
                <circle cx="18" cy="18" r="15" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="3" />
                <circle
                    cx="18"
                    cy="18"
                    r="15"
                    fill="none"
                    stroke="#9ae6b4"
                    strokeWidth="3"
                    strokeDasharray={String(Math.PI * 30)}
                    strokeDashoffset={String(Math.PI * 30 * (1 - stamina / 100))}
                    transform="rotate(-90 18 18)"
                />
            </svg>
        </StaminaRing>}
        {!battleOn && props.showLock === true && <LockChip
            type="button"
            data-control="battle-lock"
            $touch={props.touch}
            onPointerDown={stop}
            onClick={() => props.onAction('lock')}
        >Lock</LockChip>}
    </>
}

function AbilityPip(props: { id: AbilityId, touch: boolean, state: AbilityState, onCast: (id: AbilityId) => void }): JSX.Element {
    const def = ABILITIES[props.id]
    const remain = remainingCd(props.state, props.id)
    const ready = isReady(props.state, props.id)
    const frac = def.cooldown <= 0 ? 0 : remain / def.cooldown
    const visual = props.touch ? ABILITY_PHONE_VISUAL : ABILITY_DESKTOP_VISUAL
    return <PipHit
        $touch={props.touch}
        onPointerDown={stop}
        onClick={() => props.onCast(props.id)}
    >
        <PipBtn
            type="button"
            data-control={'ability-' + props.id}
            data-ability={props.id}
            data-ability-cd={remain.toFixed(2)}
            data-ability-ready={ready ? 'true' : 'false'}
            aria-label={def.aria}
            $touch={props.touch}
            $ready={ready}
            onPointerDown={stop}
            onClick={(event) => { event.stopPropagation(); props.onCast(props.id) }}
        >
            <PipDisc $size={visual} $from={def.color} $to={def.colorTo} $ready={ready}>
                <Glyph id={props.id} />
                <CooldownSvg viewBox="0 0 36 36" aria-hidden="true">
                    <circle
                        cx="18"
                        cy="18"
                        r="15.5"
                        fill="none"
                        stroke="rgba(8, 12, 16, 0.55)"
                        strokeWidth="3"
                        strokeDasharray={String(Math.PI * 31)}
                        strokeDashoffset={String(Math.PI * 31 * (1 - frac))}
                        transform="rotate(-90 18 18)"
                    />
                </CooldownSvg>
            </PipDisc>
            {!props.touch && <KeyCap>{def.key}</KeyCap>}
        </PipBtn>
    </PipHit>
}

function Glyph(props: { id: AbilityId }): JSX.Element {
    if (props.id === 'gale') {
        return <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M8 18c2-6 2-10 0-14" fill="none" stroke="#e6fffa" strokeWidth="1.8" />
            <path d="M14 18c2-6 2-10 0-14" fill="none" stroke="#e6fffa" strokeWidth="1.8" />
        </svg>
    }
    if (props.id === 'spin') {
        return <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 14c2-7 10-9 13-4" fill="none" stroke="#fff5d6" strokeWidth="1.8" />
            <path d="M18 10l1.6 3.2L16 13" fill="#fff5d6" />
        </svg>
    }
    if (props.id === 'aegis') {
        return <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 3.5l6.2 3.6v7.2L12 20.5 5.8 14.3V7.1z" fill="none" stroke="#bee3f8" strokeWidth="1.7" />
        </svg>
    }
    return <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 5l5 7-5 7-5-7z" fill="none" stroke="#f7e8ff" strokeWidth="1.6" />
        <path d="M12 8.2l2.8 3.8L12 15.8 9.2 12z" fill="none" stroke="#f7e8ff" strokeWidth="1.2" />
    </svg>
}

function stop(event: React.PointerEvent): void {
    event.stopPropagation()
}

const pulseReady = keyframes`
    0% { opacity: 0.88; }
    50% { opacity: 1; }
    100% { opacity: 0.88; }
`

const AbilityBar = styled.div<{ $touch: boolean }>`
    position: absolute;
    z-index: 7;
    left: ${p => p.$touch ? ABILITY_PHONE_LEFT : ABILITY_DESKTOP_LEFT}px;
    bottom: calc(${p => p.$touch ? ABILITY_PHONE_BOTTOM : ABILITY_DESKTOP_BOTTOM}px + env(safe-area-inset-bottom));
    display: flex;
    flex-direction: row;
    gap: 4px;
    pointer-events: none;
    background: transparent;
`

const PipHit = styled.div<{ $touch: boolean }>`
    width: ${p => p.$touch ? ABILITY_PHONE_HIT : ABILITY_DESKTOP_HIT}px;
    height: ${p => p.$touch ? ABILITY_PHONE_HIT : ABILITY_DESKTOP_HIT}px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    pointer-events: auto;
    background: transparent;
`

const PipBtn = styled.button<{ $touch: boolean, $ready: boolean }>`
    position: relative;
    width: ${p => p.$touch ? ABILITY_PHONE_VISUAL : ABILITY_DESKTOP_VISUAL}px;
    height: ${p => p.$touch ? ABILITY_PHONE_VISUAL : ABILITY_DESKTOP_VISUAL}px;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    pointer-events: auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    border-radius: 50%;
`

const PipDisc = styled.span<{ $size: number, $from: string, $to: string, $ready: boolean }>`
    position: relative;
    width: ${p => p.$size}px;
    height: ${p => p.$size}px;
    border-radius: 50%;
    background: linear-gradient(160deg, ${p => p.$from}, ${p => p.$to});
    box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.28), 0 2px 8px rgba(8, 12, 16, 0.28);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    animation: ${p => p.$ready ? pulseReady : 'none'} 1.6s ease-in-out infinite;
    svg { width: 16px; height: 16px; display: block; }
`

const CooldownSvg = styled.svg`
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
`

const KeyCap = styled.span`
    position: absolute;
    right: -1px;
    bottom: -1px;
    min-width: 10px;
    height: 10px;
    padding: 0 2px;
    border-radius: 3px;
    background: rgba(12, 16, 20, 0.72);
    color: #f7f1e4;
    font-size: 8px;
    font-weight: 800;
    line-height: 10px;
`

const PulsePing = styled.div`
    position: absolute;
    left: 50%;
    top: 132px;
    transform: translateX(-50%);
    padding: 4px 10px;
    border-radius: 999px;
    background: rgba(214, 188, 250, 0.28);
    color: #f7e8ff;
    font-size: 12px;
    font-weight: 700;
    pointer-events: none;
    z-index: 7;
`

const AegisRim = styled.div<{ $on: boolean }>`
    position: absolute;
    inset: 6px;
    border-radius: 18px;
    pointer-events: none;
    z-index: 5;
    opacity: ${p => p.$on ? 1 : 0};
    box-shadow: inset 0 0 0 3px rgba(99, 179, 237, 0.55), inset 0 0 24px rgba(190, 227, 248, 0.28);
`

const BattleRoot = styled.div<{ $shake: boolean, $flash: boolean }>`
    position: absolute;
    inset: 0;
    z-index: 7;
    pointer-events: none;
    transform: ${p => p.$shake ? 'translate(2px, 0)' : 'none'};
    background: ${p => p.$flash ? 'rgba(255, 255, 255, 0.16)' : 'transparent'};
`

const FleeBtn = styled.button`
    position: absolute;
    top: 128px;
    left: calc(50% + 92px);
    transform: none;
    pointer-events: auto;
    height: 28px;
    padding: 0 10px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.2);
    background: rgba(18, 22, 26, 0.5);
    color: #f7f1e4;
    font: inherit;
    font-size: 12px;
    font-weight: 700;
`

const EnemyBar = styled.div`
    position: absolute;
    top: 128px;
    left: 50%;
    transform: translateX(-50%);
    width: 160px;
    pointer-events: none;
    text-align: center;
    color: #f7f1e4;
`

const LockChevron = styled.div`
    color: #f6e05e;
    font-size: 12px;
    line-height: 12px;
`

const EnemyName = styled.div`
    font-size: 12px;
    font-weight: 800;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.6);
`

const EnemyTrack = styled.div`
    margin-top: 4px;
    height: 7px;
    border-radius: 999px;
    background: rgba(18, 22, 26, 0.55);
    overflow: hidden;
`

const EnemyFill = styled.div`
    height: 100%;
    background: #fc8181;
`

const StaggerTrack = styled.div`
    margin-top: 3px;
    height: 4px;
    border-radius: 999px;
    background: rgba(18, 22, 26, 0.4);
    overflow: hidden;
`

const StaggerFill = styled.div`
    height: 100%;
    background: #f6e05e;
`

const Telegraph = styled.div`
    position: absolute;
    left: 50%;
    top: 46%;
    width: 54px;
    height: 54px;
    margin-left: -27px;
    margin-top: -27px;
    border-radius: 50%;
    border: 3px solid #f6ad55;
    box-shadow: 0 0 12px rgba(246, 173, 85, 0.7);
    pointer-events: none;
    animation: ${pulseReady} 0.65s ease-in-out infinite;
`

const Hearts = styled.div`
    position: absolute;
    top: 148px;
    left: 12px;
    color: #fc8181;
    font-size: 14px;
    letter-spacing: 1px;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.55);
    pointer-events: none;
`

const DamagePop = styled.div<{ $kind: string }>`
    position: absolute;
    left: 50%;
    top: 28%;
    transform: translateX(-50%);
    color: ${p => p.$kind === 'flurry' ? '#f6e05e' : '#fff5d6'};
    font-size: 16px;
    font-weight: 800;
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.7);
    pointer-events: none;
    z-index: 1;
`

const ActionArc = styled.div<{ $touch: boolean }>`
    position: absolute;
    inset: 0;
    pointer-events: none;
`

const StrikeBtn = styled.button<{ $touch: boolean }>`
    position: absolute;
    pointer-events: auto;
    width: ${BATTLE_STRIKE}px;
    height: ${BATTLE_STRIKE}px;
    border-radius: 50%;
    border: 3px solid #d7b56a;
    background: rgba(18, 22, 26, 0.55);
    color: #fff5d6;
    font: inherit;
    font-size: 12px;
    font-weight: 800;
    ${p => p.$touch ? `
        right: ${BATTLE_PHONE_STRIKE_RIGHT}px;
        bottom: calc(${BATTLE_PHONE_STRIKE_BOTTOM}px + env(safe-area-inset-bottom));
    ` : `
        left: calc(50% + 28px);
        bottom: 18px;
    `}
`

const SideBtn = styled.button<{ $touch: boolean, $slot: 'guard' | 'dodge' }>`
    position: absolute;
    pointer-events: auto;
    width: ${BATTLE_SIDE}px;
    height: ${BATTLE_SIDE}px;
    border-radius: 50%;
    border: 1px solid rgba(255, 255, 255, 0.24);
    background: rgba(18, 22, 26, 0.5);
    color: #f7f1e4;
    font: inherit;
    font-size: 11px;
    font-weight: 750;
    ${p => p.$touch
        ? (p.$slot === 'guard'
            ? `right: ${BATTLE_PHONE_STRIKE_RIGHT + BATTLE_STRIKE + 8}px; bottom: calc(${BATTLE_PHONE_STRIKE_BOTTOM + 188}px + env(safe-area-inset-bottom));`
            : `right: ${BATTLE_PHONE_STRIKE_RIGHT}px; bottom: calc(${BATTLE_PHONE_STRIKE_BOTTOM + BATTLE_STRIKE + 56}px + env(safe-area-inset-bottom));`)
        : (p.$slot === 'guard'
            ? 'left: calc(50% - 74px); bottom: 22px;'
            : 'left: calc(50% - 128px); bottom: 22px;')}
`

const VictoryCard = styled.div`
    position: absolute;
    left: 50%;
    top: 38%;
    transform: translate(-50%, -50%);
    pointer-events: auto;
    min-width: 180px;
    padding: 12px 16px 14px;
    border-radius: 16px;
    border: 1px solid rgba(246, 224, 94, 0.55);
    background: rgba(18, 22, 26, 0.92);
    color: #fff5d6;
    font: inherit;
    z-index: 4;
`

const ContinueBtn = styled.button`
    display: block;
    width: 100%;
    margin-top: 10px;
    min-height: 44px;
    height: 44px;
    padding: 0 12px;
    border-radius: 12px;
    border: 1px solid rgba(246, 224, 94, 0.7);
    background: rgba(246, 224, 94, 0.18);
    color: #fff5d6;
    font: inherit;
    font-size: 15px;
    font-weight: 800;
    pointer-events: auto;
`

const VictoryTitle = styled.div`
    font-size: 18px;
    font-weight: 800;
`

const VictoryLine = styled.div`
    font-size: 13px;
    font-weight: 700;
`

const StaminaRing = styled.div<{ $touch: boolean }>`
    position: absolute;
    z-index: 7;
    width: 28px;
    height: 28px;
    pointer-events: none;
    ${p => p.$touch ? 'left: 204px; bottom: 160px;' : 'left: 152px; bottom: 66px;'}
    svg { width: 100%; height: 100%; display: block; }
`

const HpStrip = styled.div`
    position: absolute;
    top: 168px;
    left: 12px;
    display: flex;
    gap: 4px;
    pointer-events: none;
`

const HpSeg = styled.span`
    padding: 2px 6px;
    border-radius: 999px;
    background: rgba(18, 22, 26, 0.55);
    color: #f7f1e4;
    font-size: 10px;
    font-weight: 800;
`

const TurnOrder = styled.div`
    position: absolute;
    top: 188px;
    left: 12px;
    max-width: 180px;
    color: #f7f1e4;
    font-size: 10px;
    font-weight: 700;
    pointer-events: none;
`

const Radar = styled.div`
    position: absolute;
    left: 12px;
    bottom: 210px;
    width: 72px;
    height: 72px;
    border-radius: 50%;
    background: rgba(18, 22, 26, 0.45);
    border: 1px solid rgba(255, 255, 255, 0.2);
    pointer-events: none;
`

const RadarDot = styled.span<{ $ally?: boolean, $x: number, $y: number }>`
    position: absolute;
    left: ${p => Math.max(8, Math.min(64, p.$x))}%;
    top: ${p => Math.max(8, Math.min(64, p.$y))}%;
    width: 8px;
    height: 8px;
    margin: -4px 0 0 -4px;
    border-radius: 50%;
    background: ${p => p.$ally ? '#48bb78' : '#fc8181'};
`

const Badges = styled.div`
    position: absolute;
    top: 206px;
    left: 50%;
    transform: translateX(-50%);
    color: #f6e05e;
    font-size: 11px;
    font-weight: 800;
    pointer-events: none;
`

const ObjectiveCue = styled.div`
    position: absolute;
    top: 96px;
    left: 50%;
    transform: translateX(-50%);
    max-width: min(280px, calc(100% - 140px));
    padding: 4px 10px;
    border-radius: 999px;
    background: rgba(18, 22, 26, 0.55);
    color: #fff5d6;
    font-size: 12px;
    font-weight: 800;
    pointer-events: none;
    z-index: 8;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
`

const CombatDock = styled.div<{ $touch: boolean }>`
    position: absolute;
    left: 12px;
    bottom: calc(${p => p.$touch ? 156 : 72}px + env(safe-area-inset-bottom));
    display: flex;
    gap: 6px;
    pointer-events: none;
    z-index: 8;
`

const DockBtn = styled.button`
    pointer-events: auto;
    width: 44px;
    height: 44px;
    min-width: 44px;
    min-height: 44px;
    border-radius: 12px;
    border: 1px solid rgba(255, 255, 255, 0.24);
    background: rgba(18, 22, 26, 0.62);
    color: #fff5d6;
    font: inherit;
    font-size: 10px;
    font-weight: 800;
`

const SpellMenu = styled.div<{ $open?: boolean, $touch?: boolean }>`
    position: absolute;
    left: 12px;
    bottom: ${p => p.$touch ? 208 : 124}px;
    display: flex;
    visibility: ${p => p.$open ? 'visible' : 'hidden'};
    opacity: ${p => p.$open ? 1 : 0};
    flex-wrap: wrap;
    gap: 4px;
    max-width: min(280px, calc(100% - 124px));
    pointer-events: ${p => p.$open ? 'auto' : 'none'};
    z-index: 8;
`

const SpellBtn = styled.button`
    pointer-events: auto;
    min-height: 44px;
    padding: 0 10px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.2);
    background: rgba(18, 22, 26, 0.62);
    color: #f7f1e4;
    font: inherit;
    font-size: 11px;
    font-weight: 700;
    &:disabled { opacity: 0.4; }
`

const TargetBar = styled.div`
    position: absolute;
    top: 214px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    gap: 4px;
    align-items: center;
    pointer-events: none;
    color: #f7f1e4;
    font-size: 11px;
    font-weight: 700;
`

const TargetChip = styled.button`
    pointer-events: auto;
    min-height: 28px;
    padding: 0 8px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.22);
    background: rgba(18, 22, 26, 0.62);
    color: #f7f1e4;
    font: inherit;
    font-size: 11px;
    font-weight: 700;
`

const TrainRow = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 8px;
`

const LockChip = styled.button<{ $touch: boolean }>`
    position: absolute;
    z-index: 7;
    pointer-events: auto;
    height: ${p => p.$touch ? 44 : 28}px;
    min-width: ${p => p.$touch ? 44 : 40}px;
    padding: 0 8px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    background: rgba(18, 22, 26, 0.38);
    color: #f7f1e4;
    font: inherit;
    font-size: 11px;
    font-weight: 750;
    ${p => p.$touch ? 'left: 12px; bottom: 204px;' : 'left: 14px; bottom: 98px;'}
`

