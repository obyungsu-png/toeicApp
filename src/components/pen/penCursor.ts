/**
 * 펜 커서 — 잘 보이면서 쓰는 자리를 가리지 않게, 펜은 고른 색의 작은 마우스 화살표로 보인다 (화살표 끝이 써지는 자리).
 * 펜: 색 화살표(흰 테두리) · 마커: 실제 굵기의 반투명 점 · 지우개: 지워지는 크기의 빈 동그라미.
 * Board 의 HTML 자료에도 글자 그대로 넣으므로(materialFiles) 바깥 변수나 함수를 쓰지 않는다.
 */
export function penCursor(kind: 'pen' | 'marker' | 'eraser', color: string, width: number): string {
  if (kind === 'pen') {
    const arrow = "<svg xmlns='http://www.w3.org/2000/svg' width='15' height='20'><path d='M2 2V15.5L5.4 12.4L7.7 17.6L10.1 16.5L7.8 11.5H12.4Z' fill='" + color + "' stroke='white' stroke-width='1.6' stroke-linejoin='round' paint-order='stroke'/></svg>";
    return 'url("data:image/svg+xml,' + encodeURIComponent(arrow) + '") 2 2, default';
  }
  const r = kind === 'eraser' ? 10 : Math.max(4, width * 2);
  const c = Math.ceil(r + 3), ring = "<circle cx='" + c + "' cy='" + c + "' r='";
  const body = kind === 'eraser'
    ? ring + r + "' fill='white' fill-opacity='.25' stroke='white' stroke-width='3'/>" + ring + r + "' fill='none' stroke='#444' stroke-width='1.4'/>"
    : ring + r + "' fill='" + color + "' fill-opacity='.35' stroke='" + color + "' stroke-width='1'/>";
  const svg = "<svg xmlns='http://www.w3.org/2000/svg' width='" + c * 2 + "' height='" + c * 2 + "'>" + body + '</svg>';
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '") ' + c + ' ' + c + ', crosshair';
}
