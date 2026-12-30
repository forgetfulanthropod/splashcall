import React from 'react'
import styled from 'styled-components'
import { ACCENTS, AvatarLook, BODY_COLORS, FACES, HATS, loadLook, normalizeAvatarLook, previewKey, saveLook } from './avatar-look'

type Props = {
    look: AvatarLook
    onChange: (look: AvatarLook) => void
    onClose: () => void
}

export default function AvatarCustomizer(props: Props): JSX.Element {
    const look = normalizeAvatarLook(props.look)

    function pick(partial: { color?: string, accent?: string, parts?: Partial<AvatarLook['parts']> }): void {
        const next = saveLook({
            color: partial.color || look.color,
            accent: partial.accent || look.accent,
            parts: Object.assign({}, look.parts, partial.parts || {}),
        })
        props.onChange(next)
    }

    return <Panel data-avatar-customizer data-game-ui data-control="avatar-customizer" onPointerDown={event => event.stopPropagation()}>
        <Head>
            <Title>Look</Title>
            <Preview $color={look.color} $accent={look.accent} aria-label="Avatar preview" />
        </Head>
        <Row>
            {BODY_COLORS.map(item => (
                <Swatch
                    key={item.hex}
                    type="button"
                    data-avatar-color={item.hex}
                    data-avatar-body={item.id}
                    aria-label={item.label}
                    $on={look.color === item.hex}
                    $hex={item.hex || '#e8b892'}
                    onClick={(event) => {
                        pick({ color: item.hex })
                        const preview = event.currentTarget.closest('[data-avatar-customizer]')?.querySelector('[data-avatar-preview]')
                        if (preview != null) preview.setAttribute('data-avatar-preview', previewKey({ color: item.hex, accent: look.accent, parts: look.parts }))
                    }}
                />
            ))}
        </Row>
        <Row>
            {ACCENTS.map(item => (
                <Swatch
                    key={item.hex}
                    type="button"
                    data-avatar-accent={item.hex}
                    aria-label={item.label + ' accent'}
                    $on={look.accent === item.hex}
                    $hex={item.hex || '#1b2438'}
                    onClick={() => pick({ accent: item.hex, parts: { tunic: item.id } })}
                />
            ))}
        </Row>
        <Row>
            {HATS.map(item => (
                <Chip key={item.id} type="button" data-avatar-part={'hat:' + item.id} data-avatar-hat={item.id} $on={look.parts.hat === item.id} onClick={() => pick({ parts: { hat: item.id } })}>{item.label}</Chip>
            ))}
            {ACCENTS.map(item => (
                <Chip key={'tunic-' + item.id} type="button" data-avatar-part={'tunic:' + item.id} data-avatar-tunic={item.id} $on={look.parts.tunic === item.id} onClick={() => pick({ accent: item.hex, parts: { tunic: item.id } })}>{item.label}</Chip>
            ))}
            {FACES.map(item => (
                <Chip key={item.id} type="button" data-avatar-part={'face:' + item.id} data-avatar-face={item.id} $on={look.parts.face === item.id} onClick={() => pick({ parts: { face: item.id } })}>{item.label}</Chip>
            ))}
        </Row>
        <Save type="button" data-avatar-save onClick={props.onClose}>Save look</Save>
    </Panel>
}

export function initialLook(): AvatarLook {
    return loadLook()
}

const Panel = styled.div`
    position: absolute;
    z-index: 7;
    left: 8px;
    top: 168px;
    width: min(248px, calc(100% - 112px));
    padding: 8px;
    border-radius: 16px;
    background: rgba(18, 22, 26, 0.88);
    border: 1px solid rgba(255, 255, 255, 0.16);
    color: #f7f1e4;
    box-sizing: border-box;
    pointer-events: auto;
`

const Head = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
`

const Title = styled.div`
    font-size: 14px;
    font-weight: 800;
`

const Preview = styled.div<{ $color: string, $accent: string }>`
    width: 72px;
    height: 72px;
    border-radius: 12px;
    background: radial-gradient(circle at 50% 28%, ${p => p.$color}, ${p => p.$accent});
    border: 2px solid ${p => p.$accent};
    flex: 0 0 auto;
`

const Save = styled.button`
    margin-top: 8px;
    width: 100%;
    min-height: 44px;
    border-radius: 12px;
    border: 1px solid rgba(246, 224, 94, 0.55);
    background: rgba(246, 224, 94, 0.18);
    color: #fff5d6;
    font: inherit;
    font-weight: 800;
`

const Row = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 6px;
`

const Chip = styled.button<{ $on: boolean }>`
    min-height: 44px;
    min-width: 44px;
    padding: 0 10px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: ${p => p.$on ? 'rgba(246, 224, 94, 0.18)' : 'rgba(255, 255, 255, 0.06)'};
    color: #f7f1e4;
    font: inherit;
    font-size: 12px;
    font-weight: 700;
    white-space: nowrap;
`

const Swatch = styled.button<{ $on: boolean, $hex: string }>`
    width: 44px;
    height: 44px;
    border-radius: 50%;
    border: 3px solid ${p => p.$on ? '#f6e05e' : 'rgba(255,255,255,0.2)'};
    background: ${p => p.$hex};
    padding: 0;
`
