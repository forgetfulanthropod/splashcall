import React, { useEffect, useState } from 'react'
import styled from 'styled-components'
import { WdlV1 } from './wdl'
import { wdlThumbnail } from './wdl-thumbnail'

type Props = {
    wdl: WdlV1 | unknown
    label: string
}

export default function WorldThumb(props: Props): JSX.Element {
    const [url, setUrl] = useState(() => wdlThumbnail(props.wdl, { width: 160, height: 90 }))
    const [ready, setReady] = useState(false)

    useEffect(() => {
        let live = true
        setUrl(wdlThumbnail(props.wdl, { width: 160, height: 90 }))
        setReady(false)
        import('./wdl-thumb-render').then(mod => {
            mod.scheduleThumb(props.wdl, next => {
                if (!live) return
                setUrl(next)
                setReady(true)
            })
        }).catch(() => {
            if (live) setReady(true)
        })
        const fallback = window.setTimeout(() => {
            if (live) setReady(true)
        }, 2400)
        return () => {
            live = false
            window.clearTimeout(fallback)
        }
    }, [props.wdl])

    return <Thumb
        data-world-thumb=""
        data-world-thumb-ready={ready ? '1' : '0'}
        src={url}
        alt={props.label}
    />
}

const Thumb = styled.img`
    width: 128px;
    height: 72px;
    min-width: 128px;
    flex: 0 0 128px;
    object-fit: cover;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.06);
    display: block;
`
