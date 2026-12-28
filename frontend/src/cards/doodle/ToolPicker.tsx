import React, { useRef, useState } from 'react'
import styled from 'styled-components'
import { useClickAway } from 'ahooks'
import Slider from '../../drawer/Slider'

import BucketSvg from 'assets/icons/bucket.svg'
import EraserSvg from 'assets/icons/eraser.svg'
import BrushSvg from 'assets/icons/brush.svg'

const RoundButton = styled.button<{ isSelected?: boolean }>`
    border: 1px solid lightgray;
    box-shadow: none;
    ${p => p.isSelected && 'box-shadow: 0px 0px 0px 3px #666;'}
    border-radius: 100%;
    width: 50px;
    height: 50px;
    margin-bottom: 3px;
    background: #f4f4f4;
    &::focus-visible {
        outline: none;
    }
    & > img {
        width: 35px;
    }
`

const Wrap = styled.div`
    display: flex;
    align-items: flex-end;
    position: absolute;
    bottom: 0;
    right: 60px;
    gap: 8px;
`

const ToolsRow = styled.div`
    display: flex;
    align-items: flex-end;
`

const SliderSlot = styled.div`
    position: relative;
    width: 44px;
    height: 168px;
    margin-bottom: 4px;
    display: flex;
    align-items: center;
    justify-content: center;
    touch-action: none;
    pointer-events: auto;
    z-index: 2;
    background: rgba(244, 244, 244, 0.92);
    border: 1px solid lightgray;
    border-radius: 16px;

    [data-reach-slider-input][data-orientation="vertical"] {
        width: 28px;
        height: 148px;
        max-width: none;
    }

    [data-reach-slider-track][data-orientation="vertical"] {
        width: 10px;
        margin: 0 auto;
    }

    [data-reach-slider-handle] {
        width: 32px !important;
        height: 32px !important;
    }
`

const TOOL_LABELS = {
    bucket: 'Bucket',
    eraser: 'Eraser',
    brush: 'Brush',
}


export default function ToolPicker(
    { tool, setToolSize, setToolId, color, direction, canvasToDisplayPixelRatio }:
        { tool: { name, color?, size?}, setToolSize: (s) => void, setToolId: (id) => void, color?, direction: string, canvasToDisplayPixelRatio }
): JSX.Element {

    const [isOpen, setIsOpen] = useState<boolean>(false)
    const root = useRef()

    useClickAway(() => setIsOpen(false), root)

    const toolsUIMeta = [
        { name: 'bucket' },
        { name: 'eraser', fixedHandleColor: 'white', hasSlider: true, },
        { name: 'brush', hasSlider: true, }
    ]

    const nameToSvg = {
        bucket: BucketSvg,
        eraser: EraserSvg,
        brush: BrushSvg,
    }

    const maxBrushSize = 200
    const previewMax = Math.min(28, Math.max(10, maxBrushSize * canvasToDisplayPixelRatio))
    const handleGrowRange: [number, number] = [8, previewMax]
    const selectedMeta = toolsUIMeta.find(t => t.name === tool.name)
    const showSlider = isOpen && selectedMeta?.hasSlider === true

    return <div style={{ position: 'relative' }} ref={root} data-doodle-tools="">
        <RoundButton
            type="button"
            aria-label="Tools"
            aria-expanded={isOpen}
            title="Tools"
            onClick={() => setIsOpen(is => !is)}
        >
            <img src={nameToSvg[tool.name]} alt="" />
        </RoundButton>
        {
            isOpen &&
            <Wrap>
                {showSlider &&
                    <SliderSlot
                        data-doodle-slider=""
                        role="group"
                        aria-label="Brush size"
                        onPointerDown={e => e.stopPropagation()}
                    >
                        <Slider
                            min={1}
                            max={maxBrushSize}
                            value={tool.size}
                            vertical
                            handleColor={selectedMeta.fixedHandleColor || color}
                            handleGrowRange={handleGrowRange}
                            onChange={s => setToolSize(s)}
                        />
                    </SliderSlot>
                }
                <ToolsRow>
                    {toolsUIMeta.map((t, i) => {
                        const isSelected = t.name === tool.name
                        return <RoundButton
                            key={i}
                            type="button"
                            {...{ isSelected }}
                            aria-label={TOOL_LABELS[t.name]}
                            title={TOOL_LABELS[t.name]}
                            data-doodle-tool={t.name}
                            onClick={() => setToolId(t.name)}
                            style={{ marginRight: '6px' }}
                        >
                            <img src={nameToSvg[t.name]} alt="" />
                        </RoundButton>
                    })}
                </ToolsRow>
            </Wrap>
        }
    </div >
}
