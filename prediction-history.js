let allGames = [];
let filteredGames = [];
let currentSort = { column: 'date', direction: 'asc' };

function nflSeasonYear(dateStr) {
    if (!dateStr) return null;
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return null;
    const year = d.getUTCFullYear();
    const month = d.getUTCMonth();
    return month >= 7 ? year : year - 1;
}

function gameSeason(game) {
    if (game.seasonYear) return Number(game.seasonYear);
    return nflSeasonYear(game.date);
}

function currentNflSeasonYear() {
    return nflSeasonYear(new Date().toISOString());
}

function toggleWhy(gameId) {
    const row = document.getElementById('why-' + gameId);
    if (row) row.style.display = row.style.display === 'none' ? 'table-row' : 'none';
}
