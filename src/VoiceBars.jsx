import React, { useEffect, useRef } from "react";

// Bars that rise and fall with the microphone level, so the farmer can see the
// app hearing them. Android gives the microphone to one user at a time, so there
// the bars only animate and speech recognition keeps the microphone.
export default function VoiceBars() {
  const box = useRef(null);
  useEffect(() => {
    if (/Android/i.test(navigator.userAgent) || !navigator.mediaDevices?.getUserMedia) return undefined;
    let stream, audio, frame;
    let gone = false;
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((s) => {
        if (gone) return s.getTracks().forEach((track) => track.stop());
        stream = s;
        audio = new AudioContext();
        const analyser = audio.createAnalyser();
        analyser.fftSize = 128;
        audio.createMediaStreamSource(s).connect(analyser);
        const levels = new Uint8Array(analyser.frequencyBinCount);
        box.current.classList.add("live");
        const draw = () => {
          analyser.getByteFrequencyData(levels);
          [...box.current.children].forEach((bar, i) => {
            bar.style.height = `${10 + (levels[i] / 255) * 90}%`;
          });
          frame = requestAnimationFrame(draw);
        };
        draw();
      })
      .catch(() => {}); // the plain animation stays
    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
      audio?.close();
    };
  }, []);
  return (
    <div className="bars" ref={box} aria-hidden="true">
      {Array.from({ length: 24 }, (_, i) => <i key={i} style={{ animationDelay: `${(i % 6) * 0.12}s` }} />)}
    </div>
  );
}
