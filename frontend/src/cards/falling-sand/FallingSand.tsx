import React, { useCallback, useEffect, useRef } from 'react'
import { useAppContext } from '../../context'
import { useScene } from '../../hooks'
import { SceneApi } from '../../textureUtils'
import runSandGame from './falling-sand'
import './styles.css'

export function computeSandLayout(screenHeight: number, screenWidth?: number): { top: number, bottom: number, menu: number, play: number } {
    const phone = screenWidth != null ? screenWidth <= 600 : screenHeight >= 700 && screenHeight < 1000
    const short = screenHeight < 560
    if (phone && !short) {
        // Pixel-class phones: drop the gray menu into the old black band, keep the
        // 7-row grid above Settings, and give leftover height to the sand canvas.
        const top = 64
        const bottom = 72
        const menu = 292
        const play = Math.max(96, screenHeight - top - bottom - menu)
        return { top, bottom, menu, play }
    }
    const top = short ? 64 : 76
    const bottom = short ? 120 : 136
    let menu = Math.min(205, Math.max(120, Math.floor(screenHeight * 0.34)))
    let play = screenHeight - top - bottom - menu
    if (play < 96) {
        play = Math.max(64, screenHeight - top - bottom - 120)
        menu = screenHeight - top - bottom - play
    }
    return { top, bottom, menu, play }
}

export default function FallingSand(): JSX.Element {
    const mainCanvas = useRef()
    const menuWrapper = useRef()
    const elementTable = useRef()
    const pensize = useRef()
    const gameCanvas = useRef()
    const userstrokeCanvas = useRef()
    const offscreenParticleCanvas = useRef()
    const spigotControls = useRef()

    const { setSettings, aspect: { screenInfo } } = useAppContext()
    const layout = screenInfo == null ? null : computeSandLayout(screenInfo.height, screenInfo.width)

    const createScene = useCallback((gameWrapper, info) => {
        const refsObj = { mainCanvas, menuWrapper, elementTable, pensize, gameCanvas, userstrokeCanvas, offscreenParticleCanvas, spigotControls }
        const frame = computeSandLayout(info.height, info.width)
        return runSandGame({ ...getRefCurrents(refsObj), gameWrapper, layout: frame }, info) as SceneApi
    }, [])
    const [gameWrapperRef, scene] = useScene(createScene)

    useEffect(() => {
        if (scene == null) { return }
        // scene.onSettingsChange(s => setSettings({ ...s }))
        scene.onSettingsChange(fss => setSettings(s => ({ ...s, other: { ...fss } })))

    }, [scene, setSettings])

    return <div
        ref={gameWrapperRef}
        className="wrapper falling-sand-wrapper fallingsand"
        id="gameWrapper"
        style={layout == null ? undefined : { paddingTop: layout.top, paddingBottom: layout.bottom }}
    >
        <canvas id="gameCanvas" ref={gameCanvas} style={{ display: 'none' }}>Your browser does not support HTML5 canvas.</canvas>
        <canvas id="mainCanvas" ref={mainCanvas} style={layout == null ? { width: '100%' } : { width: '100%', height: layout.play }}></canvas>
        <canvas id="userstrokeCanvas" ref={userstrokeCanvas} style={{ display: 'none', width: '100%' }}></canvas>
        <canvas id="offscreenParticleCanvas" ref={offscreenParticleCanvas} style={{ display: 'none' }}></canvas>
        <div id="menuWrapper" ref={menuWrapper} style={layout == null ? undefined : { height: layout.menu, flex: `0 0 ${layout.menu}px` }}>
            <div className="sand-menu-row">
                <table id="elementTable" ref={elementTable}>
                </table>
                <div id="optionsCol1" className="optionsCol">
                    <div id="penSizeDiv">
                        <label htmlFor="pensize">Pen Size</label>
                        <select id="pensize" ref={pensize}></select>
                    </div>
                    <SpigotControls divRef={spigotControls} />
                </div>
            </div>
            <div id="optionsCol2" className="optionsCol" style={{ display: 'none' }}>
            </div>
        </div>
    </div>
}

function getRefCurrents<T>(refsObj: Record<string, React.MutableRefObject<T>>): Record<string, T> {
    const obj = {}
    for (const [key, val] of Object.entries(refsObj)) {
        obj[key] = val.current
    }
    return obj
}


function SpigotControls(props: { divRef: React.MutableRefObject<HTMLDivElement> }): JSX.Element {
    const NUM_SPIGOTS = 4
    const spigots = []
    for (let i = 1; i <= NUM_SPIGOTS; i++) {
        spigots.push(
            <div key={i}>
                <select id={`spigot${i}Type`} className="spigotType"></select>
                <select id={`spigot${i}Size`}></select>
            </div>
        )
    }
    return <div className="spigotControls" ref={props.divRef}>{spigots}</div>
}

