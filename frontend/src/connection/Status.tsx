/** Simple status color UI thing */

import React, { useState } from 'react'
import styled from 'styled-components'
import { useAppContext } from '../context'
import { onStatusChange, STAT } from './dataConn'


const StatusRow = styled.div`
    display: inline-flex;
    align-items: center;
    gap: 6px;
    pointer-events: auto;
    background: rgba(255, 255, 255, 0.88);
    border-radius: 999px;
    padding: 4px 10px 4px 8px;
    min-height: 28px;
    max-width: 48vw;
`
const StatusColor = styled.div<{ dataStatusColor: string }>`
    width: 10px;
    height: 10px;
    flex: 0 0 auto;
    border-radius: 50%;
    background: ${p => p.dataStatusColor};
`
const StatusText = styled.span`
    font-size: 12px;
    font-weight: 700;
    line-height: 1.2;
    color: #555;
`

const statusCopy: Record<STAT, { short: string, label: string, color: string }> = {
    [STAT.Cold]: { short: 'Not connected', label: 'Call status: not connected', color: '#C5C5C5' },
    [STAT.Connecting]: { short: 'Connecting', label: 'Call status: connecting', color: '#fff' },
    [STAT.StaleNoReceive]: { short: 'No answer', label: 'Call status: no answer from the other person', color: '#F9A811' },
    [STAT.StaleReceive]: { short: 'Unstable', label: 'Call status: connection is unstable', color: '#F4F400' },
    [STAT.Connected]: { short: 'Live', label: 'Call status: live', color: '#01D029' },
}

export default function Status(): JSX.Element {
    const [status, setStatus] = useState<STAT>(STAT.Cold)
    const { setIsCallConnected } = useAppContext()

    onStatusChange((s: STAT) => {
        setStatus(s)
        if (s === STAT.Connected) {
            setIsCallConnected(true)
        } else {
            setIsCallConnected(false)
        }
    })

    const copy = statusCopy[status] ?? statusCopy[STAT.Cold]

    return <StatusRow title={copy.label} aria-label={copy.label} role="status">
        <StatusColor dataStatusColor={copy.color} />
        <StatusText>{copy.short}</StatusText>
    </StatusRow>
}
