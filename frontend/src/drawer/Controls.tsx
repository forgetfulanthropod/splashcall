import { useClickAway } from 'ahooks'
import React, { useEffect, useRef, useState } from 'react'
import { useCreatedState } from '../cards/card-creator/store'
import styled from 'styled-components'
import { useAppContext } from '../context'
import { noSelect } from '../css-snippets.json'
import DrawerContents from './DrawerContents'
import ReloadButton from './ReloadButton'
import VolumeControl from './VolumeControl'

import MutedSvg from 'assets/icons/mic is muted.svg'
import UnmutedSvg from 'assets/icons/mic is on.svg'
import CogSvg from 'assets/icons/cog.svg'

const Root = styled.div<{ isDrawerOpen: boolean }>`
  position: absolute;
  z-index: 100;
  bottom: 0;
  right: 0;
  left: 0;
  ${p => p.isDrawerOpen && 'left: initial; max-width: 600px;'}
  @media only screen and (max-width: 600px){
    left: 0
  }
  display: flex;
  padding: 15px;
  justify-content: flex-end;
  pointer-events: none;
  flex-direction: column;
`

const DrawerButton = styled.a<{ isDrawerOpen: boolean, contentType: ContentType }>`
  ${noSelect}
  align-self: flex-end;
  pointer-events: initial;
  border-radius: ${p => p.isDrawerOpen ? '20px 20px 0 0' : '50%'};
  border: 1px solid gray;
  ${p => p.isDrawerOpen && 'border-bottom: none;'}
  background: ${p => p.isDrawerOpen ? '#DFE5EC' : 'rgba(255,255,255,.8)'};
  position: relative;
  ${p => p.isDrawerOpen && 'top:2px;'}
  display: inline-block;
  cursor: pointer;
  width: 60px;
  height: 60px;

  /* Round div holding the gear image */
  .settings {
    background: rgba(120,120,120,.9);
    width: 28px;
    height: 28px;
    position: absolute;
    right: 0;
    transform: translate(50%, -50%);
    border-radius: 50%;
    border: 1px solid #ddd;
    img {
      width: 18px;
      margin: 5px;
    }
    @media (max-width: 600px) {
      width: 44px;
      height: 44px;
      right: 8px;
      top: -52px;
      transform: none;
      img {
        width: 22px;
        margin: 11px;
      }
    }
    ${p => p.contentType === 'settings' && `
      width: 32px;
      height: 32px;
      transform: none;
      left: 12px;
      top: 12px;
      line-height: 32px;
      background: rgba(140,140,140,.9);
      img {
        width: 20px;
        margin: 6px;
      }
    `}
  }

  /* One div with this class for each rectangle */
  .card {
    display: inline-block;
    width: 22px;
    height: 44px;
    position: absolute;
    left: 18px;
    top: 8px;
    border-radius: 3px;
    box-shadow: 1px 1px 3px 0 #666;
    pointer-events: none;
    transition: transform .4s;
    /* Counts according to DrawerButton */
    &:nth-child(1) {
      transform: rotate(-32deg);
      background: rgb(255, 205, 112);
    }
    &:nth-child(2) {
      transform: rotate(32deg);
      background: rgb(245, 66, 75);
    }
    &:nth-child(3) {
      transform: rotate(16deg);
      background: rgb(173, 252, 255);
    }
    &:nth-child(4) {
      transform: rotate(-16deg);
      background: rgb(235, 173, 255);
    }
    &:nth-child(5) {
      background: #8FDBF4;
    }
  }
  &:hover {
    .card {
      &:nth-child(1) {
        transform: rotate(-16deg);
      }
      &:nth-child(2) {
        transform: rotate(16deg);
      }
      &:nth-child(3) {
        transform: rotate(8deg);
      }
      &:nth-child(4) {
        transform: rotate(-8deg);
      }
    }
  }
`

const BottomLeftButtonWrap = styled.div<{ isDrawerOpen: boolean }>`
  ${noSelect}
  position: absolute;
  left: ${p => p.isDrawerOpen ? '26px' : '12px'};
  bottom: ${p => p.isDrawerOpen ? '16px' : '12px'};
  transition: .4s;
  display: flex;
  align-items: flex-end;
  gap: 8px;
  pointer-events: none;
  & > * {
    pointer-events: auto;
  }
  @media (max-width: 760px), (pointer: coarse) {
    align-items: center;
    gap: 2px;
  }
`

const DrawerWrap = styled.div`
  position: relative;
  align-self: flex-end;
  pointer-events: none;
`

const CardsLabel = styled.span`
  position: absolute;
  top: 50%;
  right: calc(100% + 6px);
  transform: translateY(-50%);
  font-size: 11px;
  font-weight: 700;
  line-height: 1.2;
  color: #444;
  background: rgba(255, 255, 255, 0.92);
  border-radius: 8px;
  padding: 3px 7px;
  pointer-events: none;
  white-space: nowrap;
  @media (pointer: coarse) {
    /* Keep the helper left of the switcher. The phone Settings gear sits
       above the Cards button (top: -52px), so a pill stacked there is covered. */
    top: 50%;
    right: calc(100% + 6px);
    left: auto;
    bottom: auto;
    transform: translateY(-50%);
  }
`

type ContentType = 'cards' | 'settings'
export default function Controls(): JSX.Element {
  const {
    isMicMuted, setIsMicMuted,
    settings: { id },
    settings
  } = useAppContext()
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)
  const [contentType, setContentType] = useState<ContentType>()
  const rootRef = useRef(null)
  useClickAway(() => {
    setIsDrawerOpen(false)
    setContentType('cards')
  }, rootRef)
  useEffect(() => {
    setIsDrawerOpen(false)
    setContentType('cards')
  }, [id])

  const activeCreatedId = useCreatedState().activeId
  const previousCreated = useRef(activeCreatedId)
  useEffect(() => {
    if (previousCreated.current !== activeCreatedId) {
      previousCreated.current = activeCreatedId
      setIsDrawerOpen(false)
      setContentType('cards')
    }
  }, [activeCreatedId])

  const hasSettings = activeCreatedId == null && (
    (settings?.drawer != null && Object.keys(settings?.drawer).length > 0)
    || settings?.sourceUrl != null
  )

  return <Root {...{ isDrawerOpen }} ref={rootRef}>
    <BottomLeftButtonWrap className="chrome-cluster" {...{ isDrawerOpen }}>
      {isMicMuted ?
        <button
          id="MuteButton"
          type="button"
          className="chrome-btn"
          aria-label="Unmute microphone"
          title="Unmute microphone"
          onClick={() => setIsMicMuted(false)}
        >
          <img src={MutedSvg} alt="" />
          <span className="chrome-label">Mic</span>
        </button> :
        <button
          id="MuteButton"
          type="button"
          className="chrome-btn"
          aria-label="Mute microphone"
          title="Mute microphone"
          onClick={() => setIsMicMuted(true)}
        >
          <img src={UnmutedSvg} alt="" />
          <span className="chrome-label">Mic</span>
        </button>
      }
      <VolumeControl />
      <ReloadButton />
    </BottomLeftButtonWrap>

    {/* maybe bind drag here to cover button and contents.. */}
    {/* TODO: fix: changing onClick to onPointerUp causes random texture switching */}
    <DrawerWrap>
    {!isDrawerOpen && <CardsLabel data-chrome="cards-label">Games</CardsLabel>}
    <DrawerButton
      id="DrawerButton"
      role="button"
      aria-label="Cards"
      title="Switch games and tools"
      onClick={() => {
        setIsDrawerOpen(isOpen => !isOpen || contentType !== 'cards')
        setContentType('cards')
      }}
      {...{ isDrawerOpen, contentType }} >
      {contentType === 'cards' && <>
        <div className="card"></div>
        <div className="card"></div>
        <div className="card"></div>
        <div className="card"></div>
        <div className="card"></div>
      </>}
      {hasSettings && <div className="settings"
        role="button"
        aria-label="Settings"
        title="Settings"
        onClick={e => {
          e.stopPropagation()

          setIsDrawerOpen(isOpen => {
            if (isOpen) setContentType('cards')
            else setContentType('settings')

            return !isOpen
          })

        }}
      >
        <img src={CogSvg} alt="" />
      </div>}
    </DrawerButton>
    </DrawerWrap>

    <DrawerContents {...{ isDrawerOpen, type: contentType }} />
  </Root>
}
