# Voice Looper

One shared clock. Several tracks. The microphone stays open from the first take until the looper is closed.

## Transport

The master clock is the song position in seconds. Play stores the audio-clock time when playback started. While playing, the position is that start plus how far the audio clock has moved. Stop freezes the position. Seek jumps the position and restarts every sounding loop from the new place.

There is no song end. The clock does not stop at 16 bars or at 32 bars, and it does not throw away a take because that time has passed. Every track keeps looping for as long as the transport is playing. An end bar of 0 means forever. A saved end bar does not silence the track either: playback no longer closes the scheduling window.

A count-in, when it is on, waits one bar and then starts the take on the downbeat. The status line says "Count-in…" and the button says "Count". When count-in is off and the clock is already running, the take still waits for the next bar so it lines up, but the status line says "Waiting for bar…" and the button says "Wait", not "Count". A second tap during that wait starts the take immediately. It does not cancel the take. The metronome clicks on that same clock. It is not part of a recorded take.

## Loop length

The first take sets the master length.

- A free take keeps the number of samples that were actually recorded.
- A 1, 2, 4, or 8 bar take uses that many bars at the current tempo. One bar is four beats.

Later takes are written into that same length. Each track then loops on its own buffer, starting together at position zero, so a shorter layer repeats inside the master loop and a full-length layer stays in step with it.

## Layering

Recording track N does not replace tracks 1 through N-1. Those buffers keep playing on the master clock while the new take is captured, including when the new take starts long after the first one (tens of seconds later). Rec on a free take that is already recording ends that take and loops it. Rec on a different track keeps any audio already captured on the previous take. A take is dropped only when it failed, and that failure is shown. The clock running past the old song length is not a failure and does not drop the take. Dub mixes the new audio on top of that track's existing buffer. The other tracks are left alone.

## Per track

- Rec arms a new take for that track.
- Dub records over the current buffer and mixes the two.
- Mute removes the track from the mix and leaves the buffer in place. Mute again brings it back.
- Clear drops that track's buffer. Other tracks keep theirs.

## Alignment

A take is shifted earlier by the output latency plus the context base latency, capped at a quarter of a second, so a part sung against a loop that has already left the speakers lands on the same sample as that loop. Playback of each layer is scheduled from the master position. The mix at sample N is the sum of every unmuted layer at that sample, each layer wrapped on its own length.

## Microphone and audio clock

There is one AudioContext and one microphone stream for the whole session.

- `resume()` is requested in the same turn as the tap, before any await.
- The stream is reused for every take. If its tracks have ended, a new stream is opened and connected to the existing input. The context stays open and the worklet is not rebuilt.
- The stream's tracks are not stopped between takes. The context is not closed between takes. Both are released only when the looper is left.
- The capture path is the worklet (or the script processor where a worklet cannot load). That node is created once and told to record or stop by a message. It is not destroyed after track 1.
- A MediaRecorder is used only when there is no worklet or script processor. It records a clone of the stream. Stopping the recorder stops the clone, not the live tracks the worklet is reading. Starting a recorder on the live stream and then stopping it is what makes Android Chrome end the microphone, so the next track records silence.
- A decoded file that is not at the context sample rate is resampled before it is stored.

## Mix

Each track has its own buffer, gain, and mute. The master bus sums them. Mute is a gain of zero. Clear removes the buffer so that track adds silence. Dub adds the new samples onto the old ones and turns the sum down only if it would clip.

A recorded take never exceeds the peak of the input that made it, and it never goes above 0.98. The tuner’s make-up lift is held to that ceiling so a tuned take does not clip on playback or in a WAV export.

## State

The song state is a pure reducer. It holds the tempo, the master length in samples, the play position, and each track's buffer, mute, and bar count. Record, mute, clear, play, and stop return a new state and do not touch the audio devices. The Web Audio graph applies that state. A separate decision says whether a take may stop the microphone or close the context. That decision is always no until the looper is closed.
