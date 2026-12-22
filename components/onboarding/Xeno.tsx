import Svg, { Circle, G, Path, Rect } from "react-native-svg";

// Flat counterpart of gridgo-bot/src/robot.js. Articulated at the neck and
// shoulders so the visor, printer and hands stay rigid during a gesture.
const ink = "#16161D";
const shell = "#FFFEF6";
const gold = "#FFC20E";
const shade = "#D1D4DC";
const edge = { stroke: ink, strokeWidth: 3.5, strokeLinejoin: "round", strokeLinecap: "round" } as const;

function Head() {
  return (
    <G {...edge}>
      <Path d="M18 50 10 17q-1-7 5-8 6-1 8 6l7 30m112 5 8-33q1-7-5-8-6-1-8 6l-7 30" fill={gold} />
      <Rect x={6} y={38} width={148} height={36} rx={12} fill={gold} />
      <Path d="M14 55C14 24 40 4 80 4s66 20 66 51c0 33-26 47-66 47S14 88 14 55Z" fill={shell} />
      <Path d="M16 57q8 36 126 4-4 39-62 39T16 57" fill={gold} stroke="none" />
      <Path d="M39 25q13-10 34-11" fill="none" stroke="#ECEBE5" strokeWidth={6} />
      <Path d="M24 56q0-24 22-26 34-4 68 0 22 2 22 26v5q0 23-23 26-33 4-66 0-23-3-23-26Z" fill={ink} />
      <Path d="M31 53q0-16 18-17 24-3 53-1L32 65Z" fill="#30313B" stroke="none" />
      <Path d="M70 72q10 10 20 0" stroke={shell} strokeWidth={4} fill="none" />
      <Path d="M39 68h6m70 0h6" stroke="#FF9778" strokeWidth={4} />
    </G>
  );
}

function Eyes() {
  return (
    <G fill={shell}>
      <Rect x={48} y={46} width={14} height={18} rx={5} />
      <Rect x={98} y={46} width={14} height={18} rx={5} />
    </G>
  );
}

function Body() {
  return (
    <G {...edge}>
      <Rect x={41} y={164} width={29} height={33} rx={14} fill={gold} transform="rotate(16 55 175)" />
      <Rect x={90} y={164} width={29} height={33} rx={14} fill={gold} transform="rotate(-16 105 175)" />
      <Rect x={26} y={88} width={108} height={93} rx={43} fill={gold} />
      <Rect x={35} y={90} width={90} height={90} rx={38} fill={shell} />
      <Path d="M39 130q0-38 41-38t41 38q-41-37-82 0" stroke="none" fill={shade} />
      {Array.from({ length: 9 }, (_, i) => (
        <Circle key={i} cx={73+(i%3)*7} cy={115+Math.floor(i/3)*7} r={i === 2 ? 3.5 : 2.5}
          fill={i === 2 ? gold : ink} opacity={i === 2 ? 1 : 0.35 + (i%4)*0.18} stroke="none" />
      ))}
      <Rect x={48} y={139} width={64} height={10} rx={5} fill={ink} />
      <Path d="M57 145h46q0 22-6 25H51q6-7 6-25Z" fill="white" strokeWidth={2.5} />
      <Path d="M65 154h28m-29 7h18" stroke={shade} strokeWidth={3} />
    </G>
  );
}

function Arm() {
  return (
    <G {...edge}>
      <Rect x={3} y={3} width={25} height={63} rx={13} fill={shell} />
      <Path d="M3 40h25v13a12.5 12.5 0 0 1-25 0Z" fill={gold} />
    </G>
  );
}

export function Xeno({ part = "portrait" }: { part?: "portrait" | "head" | "eyes" | "body" | "arm" }) {
  const viewBox = part === "arm" ? "0 0 31 69" : part === "body" ? "0 0 160 202" : "0 0 160 106";
  return (
    <Svg viewBox={viewBox} width="100%" height="100%">
      {part === "body" && <Body />}
      {part === "arm" && <Arm />}
      {(part === "head" || part === "portrait") && <Head />}
      {(part === "eyes" || part === "portrait") && <Eyes />}
    </Svg>
  );
}
