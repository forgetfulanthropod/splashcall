import React, { useEffect, useState } from 'react'

import { emitDataEvent, onDataEvent } from '../connection/dataConn'
import { useAppContext } from '../context'
import ReloadSvg from "assets/icons/reload.svg"

export default function ReloadButton(): JSX.Element {
    const { reload$, resizer$ } = useAppContext()
    const [hardReloadTimeout, setHardReloadTimeout] = useState((fn, t) => void [fn, t])

    useEffect(() => {
        onDataEvent('reload', () => {
            resizer$.emit({ type: "resize" })
            reload$.emit({})
        })
        onDataEvent('hardReload', () => {
            location.reload()
        })
    })

    function hardReload() {
        setHardReloadTimeout(setTimeout(
            () => {
                emitDataEvent('hardReload', null)
                location.reload()
            },
            4000
        ))
    }

    function softReload() {
        clearTimeout(hardReloadTimeout)

        resizer$.emit({ type: "resize" })
        reload$.emit({ fromClick: true })
        emitDataEvent('reload', null)
    }

    return <button
        id="Reload"
        type="button"
        className="chrome-btn reload"
        aria-label="Reload. Hold to refresh the page"
        title="Reload. Hold to refresh the page"
        onPointerDown={() => { hardReload() }}
        onPointerUp={() => softReload()}
        onPointerCancel={() => softReload()}
        onContextMenu={e => e.preventDefault()}
    >
        <img src={ReloadSvg} alt="" />
        <span className="chrome-label">Reload</span>
    </button>
}
