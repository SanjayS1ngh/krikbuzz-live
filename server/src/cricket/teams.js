// The two fictional teams that play the endless "demo" match.
// Players are listed in batting order. The last five of each side also bowl.
// Names are unique across both teams, so a name alone identifies a player.

export const TEAMS = {
  MUM: {
    code: 'MUM',
    name: 'Mumbai Mavericks',
    players: [
      'Arjun Mehta', 'Rohan Kulkarni', 'Vikram Shetty', 'Kabir Desai', 'Ishaan Patil',
      'Dev Malhotra', 'Aakash Rane', 'Nikhil Joshi', 'Pranav Gokhale', 'Siddharth Naik', 'Yash Pawar',
    ],
  },
  CHE: {
    code: 'CHE',
    name: 'Chennai Chargers',
    players: [
      'Karthik Raman', 'Surya Iyer', 'Pradeep Natarajan', 'Vijay Subramanian', 'Ashwin Rao',
      'Dinesh Kumar', 'Bala Murugan', 'Harish Srinivasan', 'Gautham Pillai', 'Senthil Raj', 'Murali Venkat',
    ],
  },
};

export function battingOrder(teamCode) {
  return TEAMS[teamCode].players;
}

// The five bowlers: the last five in the batting order.
export function bowlers(teamCode) {
  return TEAMS[teamCode].players.slice(6);
}
