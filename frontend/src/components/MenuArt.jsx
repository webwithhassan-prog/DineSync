import React from 'react';

// Draws one printed menu sheet from the instructions made by utils/menuLayout.js.

function Op({ o }) {
  switch (o.t) {
    case 'g':
      return <g transform={`translate(${o.x} ${o.y})`}>{o.ops.map((p, i) => <Op key={i} o={p} />)}</g>;
    case 'rect':
      return <rect x={o.x} y={o.y} width={o.w} height={o.h} rx={o.rx} fill={o.fill} stroke={o.stroke || 'none'} strokeWidth={o.sw} />;
    case 'line':
      return <line x1={o.x1} y1={o.y1} x2={o.x2} y2={o.y2} stroke={o.stroke} strokeWidth={o.sw} strokeDasharray={o.dash || undefined} strokeLinecap={o.dash ? 'round' : 'butt'} />;
    case 'image':
      return <image href={o.href} x={o.x} y={o.y} width={o.w} height={o.h} preserveAspectRatio={`${o.align} meet`} />;
    case 'text':
      return <text x={o.x} y={o.y} textAnchor={o.anchor} fontFamily={o.font} fontWeight={o.weight} fontSize={o.size} letterSpacing={o.spacing || undefined} fill={o.fill} style={{ whiteSpace: 'pre' }}>{o.text}</text>;
    default:
      return null;
  }
}

export function MenuSheet({ sheet, ...rest }) {
  return <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${sheet.w} ${sheet.h}`} width={`${sheet.w}mm`} height={`${sheet.h}mm`} {...rest}>
    <rect width={sheet.w} height={sheet.h} fill="#ffffff" />
    {sheet.ops.map((o, i) => <Op key={i} o={o} />)}
  </svg>;
}
