/** Entire menu on top of the screen. */

import React from 'react'
import styled from 'styled-components'
import { useAppContext } from '../context'
import { noSelect } from '../css-snippets.json'
import NameEditor, { Label } from './NameEditor'
import { doCall, hangup } from './peerConnection'

import SplashcallnameSvg from 'assets/icons/splashcall-name.svg'
import CopySvg from 'assets/icons/copy.svg'
import ShareSvg from 'assets/icons/share.svg'
import PhonehangupSvg from 'assets/icons/phone-hang-up.svg'
import toast from 'react-hot-toast'


const Root = styled.div`
  pointer-events: none;
  width: 100%;
  max-width: 560px;
  margin: 0 auto;
`
const ShareCallMenu = styled.div`
  pointer-events: initial;
  border-radius: 12px;
  border: 1px solid gray;
  background: #fff;
  margin-bottom: 10px;
  & > *:first-child {
    padding: 10px 10px 0 10px;
  }
  & > *:nth-child(2) {
    border-top: 1px solid gray;
  }
`
const CopyShareSection = styled.div`
  display: flex;
  padding: 0 10px 0 10px;
`
const CopyShareButton = styled.button`
  ${noSelect}
  font: inherit;
  color: inherit;
  background: transparent;
  border: none;
  flex-grow: 1;
  width: 50%;
  min-height: 44px;
  text-align: center;
  padding: 10px 12px;
  cursor: pointer;
  font-weight: 700;
  &:last-child:not(:first-child) {
    border-left: 1px solid gray;
  }
  & > img {
    width: 22px;
    height: 22px;
    position: relative;
    top: 6px;
    margin-right: 6px;
  }
`
const ShareNote = styled.div`
  padding: 0 12px 8px;
  text-align: center;
  color: #444;
  font-size: 14px;
  line-height: 1.35;
`
const RoomUrl = styled.div`
  margin-top: 4px;
  font-size: 12px;
  color: #666;
  word-break: break-all;
`
const Or = styled.div`
  pointer-events: none;
  background: gray;
  border-radius: 1px;
  width: 100%;
  text-align: center;
  height: 2px;
  margin-top: 35px;
  margin-bottom: 35px;
  & > span {
    ${noSelect}
    display: inline-block;
    width: 36px;
    height: 36px;
    line-height: 33px;
    color: gray;
    background: #fafafa;
    border-radius: 100%;
    position: relative;
    top: -14px;
  }
`
const JoinCallMenu = styled.div`
  pointer-events: initial;
  padding: 10px;
  border-radius: 12px;
  border: 1px solid gray;
  background: #fff;
  text-align: center;
`
const FirstConnectionPanel = styled.div`
  pointer-events: initial;
  padding: 10px;
  border-radius: 12px;
  border: 1px solid gray;
  background: #fff;
  text-align: center;
  margin-bottom: 12px;
`

type Children = JSX.Element[] | JSX.Element
export default function ConnectMenu(props: { children: Children, otherName, setOtherName }): JSX.Element {
  const { isCallConnected, myName, setMyName } = useAppContext()
  const hand = props.children

  const attemptingFirstConnection = myName === '' && props.otherName.length > 1

  return <Root>
    {!isCallConnected ?
      <>
        {attemptingFirstConnection &&
          <FirstConnectionPanel>
            <div style={{ overflow: 'hidden', marginBottom: '-40px' }}>{hand}</div>
            <div style={{ maxWidth: '500px', margin: 'auto', color: '#666' }}>
              <div style={{ textAlign: 'left', lineHeight: '40px' }}>enter name to join a </div>
              <img src={SplashcallnameSvg} alt="splashcall" style={{ maxWidth: '250px' }} />
              <div style={{ textAlign: 'right', marginTop: '-18px' }} >
                with <span style={{ fontSize: '28px' }}>{props.otherName}</span>
              </div>
            </div>
          </FirstConnectionPanel>
        }
        <ShareCallMenu>
          <NameEditor
            label="YOUR NAME"
            placeholder="Your name (2+ letters)"
            value={myName}
            onUpdate={v => setMyName(v)}
          >
            {!attemptingFirstConnection && hand}
          </NameEditor>
          {myName != '' &&
            <>
              <ShareNote>
                <div>Share this link with a friend</div>
                <RoomUrl>{roomUrl(myName)}</RoomUrl>
              </ShareNote>
              <CopyShareSection>
                <CopyShareButton type="button" onClick={() => copy(roomUrl(myName))}>
                  <img src={CopySvg} alt="" /> Copy link
                </CopyShareButton>
                {navigator.share != null && <CopyShareButton type="button" onClick={() => share(roomUrl(myName))}>
                  <img src={ShareSvg} alt="" /> Share
                </CopyShareButton>}
              </CopyShareSection>
            </>
          }
        </ShareCallMenu>

        {myName != '' && <>
          <Or><span>or</span></Or>
          <JoinCallMenu>
            <NameEditor
              label="ENTER THEIR NAME"
              placeholder="Their name"
              value={props.otherName}
              onUpdate={v => { props.setOtherName(v); doCall(v) }}
              hasClearButton
            />
          </JoinCallMenu>
        </>}
      </> :
      <ShareCallMenu>
        <div style={{ textAlign: 'left', overflow: 'hidden' }}>
          <Label>you are on a call with {props.otherName}</Label>
          {hand}
        </div>
        <CopyShareSection>

          <CopyShareButton
            type="button"
            onClick={() => hangup(true, true)}>
            <img src={PhonehangupSvg} alt="" /> hang up
          </CopyShareButton>

        </CopyShareSection>
      </ShareCallMenu>
    }
  </Root >
}

function roomUrl(name: string): string {
  return `${location.origin}/${name}`
}

function copy(url: string) {
  navigator.clipboard
    .writeText(url)
    .then(() => toast('Link copied'), () => toast('Could not copy the link'))
}

async function share(url: string) {
  await navigator.share({ title: 'this is my Splashcall link', url })
}
