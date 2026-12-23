import React, { useRef, useState } from 'react'
import { useClickAway } from 'ahooks'
import { useAppContext } from '../context'
import Slider from './Slider'

import MutedSvg from 'assets/icons/sound is muted.svg'
import UnmutedSvg from 'assets/icons/sound is on.svg'
import VoiceSvg from "assets/icons/voice.svg"
import SoundSvg from "assets/icons/sound effects.svg"

export default function Controls(): JSX.Element {
    const {
        voiceVolume, setVoiceVolume,
        feedbackVolume, setFeedbackVolume,
    } = useAppContext()

    const [isMenuOpen, setIsMenuOpen] = useState(false)

    const root = useRef(null)
    useClickAway(() => setIsMenuOpen(false), root)

    const volumeIcon = (!voiceVolume && !feedbackVolume) ? MutedSvg : UnmutedSvg

    return <div id="VolumeControl" style={{ display: 'inline-block', position: 'relative' }} ref={root} >
        {
            isMenuOpen && <div className="chrome-volume-menu" style={{ background: 'white', border: '1px solid gray', borderRadius: '3px', bottom: 'calc(100% + 8px)', left: 0, position: 'absolute', width: '220px', zIndex: 100, boxShadow: '0 0 0 3px white' }}>
                <div style={{ display: 'flex', margin: '20px' }}>
                    <img src={VoiceSvg} alt="Voice" title="Voice" style={{ width: '20px', marginRight: '16px' }} />
                    <Slider min={0} max={11} value={voiceVolume} onChange={value => setVoiceVolume(value)} style={{ width: '100%' }} />
                </div>
                <div style={{ display: 'flex', margin: '20px' }}>
                    <img src={SoundSvg} alt="Sound effects" title="Sound effects" style={{ width: '20px', marginRight: '16px', position: 'relative', left: '-4px' }} />
                    <Slider min={0} max={11} value={feedbackVolume} onChange={value => setFeedbackVolume(value)} style={{ width: '100%' }} />
                </div>
            </div>
        }
        <button
            type="button"
            className="chrome-btn"
            aria-label="Volume"
            title="Volume"
            onClick={() => setIsMenuOpen(!isMenuOpen)}
        >
            <img src={volumeIcon} alt="" />
            <span className="chrome-label">Sound</span>
        </button>
    </div >
}
