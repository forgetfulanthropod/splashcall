import React, { useEffect, useRef, useState } from 'react'
import styled from 'styled-components'
import * as THREE from 'three'
import { ACCENTS, AvatarLook, BODY_COLORS, FACES, HATS, loadLook, normalizeAvatarLook, previewKey, saveLook } from './avatar-look'
import { makeTraveler, poseTraveler } from './traveler'

type Props = {
    look: AvatarLook
    onChange: (look: AvatarLook) => void
}

export default function AvatarCustomizer(props: Props): JSX.Element {
    const look = normalizeAvatarLook(props.look)
    const canvasRef = useRef<HTMLCanvasElement | null>(null)
    const lookRef = useRef(look)
    lookRef.current = look
    const [previewReady, setPreviewReady] = useState(false)

    useEffect(() => {
        const canvas = canvasRef.current
        if (canvas == null) return undefined
        let renderer: THREE.WebGLRenderer | null = null
        try {
            renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true })
        } catch (err) {
            return undefined
        }
        renderer.setPixelRatio(1)
        renderer.setSize(72, 72, false)
        const scene = new THREE.Scene()
        const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 20)
        camera.position.set(0, 1.15, 2.6)
        camera.lookAt(0, 0.95, 0)
        scene.add(new THREE.HemisphereLight(0xfff4dc, 0x6a7a58, 1))
        let rig = makeTraveler({ role: 'player', biome: 'meadow', look: lookRef.current })
        scene.add(rig.root)
        let frame = 0
        let alive = true
        let built = previewKey(lookRef.current)
        const tick = (time: number): void => {
            if (!alive || renderer == null) return
            const next = previewKey(lookRef.current)
            if (next !== built) {
                scene.remove(rig.root)
                rig = makeTraveler({ role: 'player', biome: 'meadow', look: lookRef.current })
                scene.add(rig.root)
                built = next
            }
            poseTraveler(rig.root, 'idle', time / 1000, 0, 0)
            rig.mixer.update(0.016)
            renderer.render(scene, camera)
            frame = window.requestAnimationFrame(tick)
        }
        frame = window.requestAnimationFrame(tick)
        setPreviewReady(true)
        return () => {
            alive = false
            window.cancelAnimationFrame(frame)
            renderer?.dispose()
        }
    }, [])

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
            <Preview
                ref={canvasRef}
                data-avatar-preview-ready={previewReady ? '1' : '0'}
                width={72}
                height={72}
                aria-label="Avatar preview"
            />
        </Head>
        <Row>
            {BODY_COLORS.map(item => (
                <Swatch
                    key={item.hex}
                    type="button"
                    data-avatar-color={item.hex}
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
                <Chip key={item.id} type="button" data-avatar-part={'hat:' + item.id} $on={look.parts.hat === item.id} onClick={() => pick({ parts: { hat: item.id } })}>{item.label}</Chip>
            ))}
            {FACES.map(item => (
                <Chip key={item.id} type="button" data-avatar-part={'face:' + item.id} $on={look.parts.face === item.id} onClick={() => pick({ parts: { face: item.id } })}>{item.label}</Chip>
            ))}
        </Row>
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

const Preview = styled.canvas`
    width: 72px;
    height: 72px;
    border-radius: 12px;
    background: radial-gradient(circle at 50% 30%, #8ec8f0, #3d5a48);
    flex: 0 0 auto;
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
