const letters = ['1000111001101011001110001', '0111010001111111000110001', '0111110000011100000111110', '1000110001111111000110001'];
export function NashMark() {
  return <svg className="nash-mark" viewBox="0 0 118 26" role="img" aria-label="Nash">{letters.flatMap((letter, index) => [...letter].map((dot, i) => dot === '1' ? <circle key={`${index}-${i}`} cx={index * 30 + (i % 5) * 5 + 3} cy={Math.floor(i / 5) * 5 + 3} r="1.6" fill="currentColor" /> : null))}</svg>;
}
