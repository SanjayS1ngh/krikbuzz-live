import { picture } from '../players.js';

const PLAYERS = [['Ishaan Patil', 'bat'], ['Senthil Raj', 'bowl'], ['Nikhil Joshi', 'bat'], ['Harish Srinivasan', 'bowl'], ['Surya Iyer', 'bat']];

// A few players on the grass, at the foot of the quieter pages. Decoration only.
export function Lineup() {
  return (
    <div className="lineup" aria-hidden="true">
      {PLAYERS.map(([name, kind]) => <img key={name} src={picture(name, kind)} alt="" width="440" height="568" />)}
    </div>
  );
}
