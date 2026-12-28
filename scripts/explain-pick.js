function fmt(n) {
    const sign = n > 0 ? '+' : '';
    return sign + n.toFixed(1);
}

function analyzeInjuryImpact(teamName, injuries) {
    const teamInjuries = (injuries && injuries[teamName]) || [];
    const seen = new Set();
    const rows = [];
    for (const injury of teamInjuries) {
        const playerName = injury.athlete && injury.athlete.displayName || 'Unknown';
        const key = playerName.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        rows.push(injury);
    }
    const impact = { points: 0, notes: [] };
    let olStartersOut = 0;
    let starterQbOut = false;
    const depth = (injury) => Number(injury.depthChartOrder || injury.depthChartPosition || 99) || 99;
    const statusOf = (injury) => String(injury.status || '').toLowerCase();
    const commentOf = (injury) => String(injury.longComment || '').toLowerCase();
    const isOut = (injury) => statusOf(injury) === 'out' || commentOf(injury).includes('ruled out');
    const isDoubtful = (injury) => statusOf(injury) === 'doubtful' || commentOf(injury).includes('doubtful');
    const isQuestionable = (injury) => statusOf(injury) === 'questionable' || commentOf(injury).includes('questionable');

    for (const injury of rows) {
        const position = String(injury.athlete && injury.athlete.position || '').toUpperCase();
        const playerName = injury.athlete && injury.athlete.displayName || 'Unknown';
        const slot = depth(injury);
        const starter = slot === 1;
        if (position === 'QB') {
            if (starter && isOut(injury)) { impact.points -= 8; starterQbOut = true; impact.notes.push('🏥 ' + playerName + ' (QB1) out (-8 pts)'); }
            else if (starter && isDoubtful(injury)) { impact.points -= 6; impact.notes.push('🏥 ' + playerName + ' (QB1) doubtful (-6 pts)'); }
            else if (starter && isQuestionable(injury)) { impact.points -= 2; impact.notes.push('🏥 ' + playerName + ' (QB1) questionable (-2 pts)'); }
            continue;
        }
        if (position === 'RB' && starter) {
            if (isOut(injury)) { impact.points -= 4; impact.notes.push('🏥 ' + playerName + ' (RB1) out (-4 pts)'); }
            else if (isDoubtful(injury)) { impact.points -= 3; impact.notes.push('🏥 ' + playerName + ' (RB1) doubtful (-3 pts)'); }
            else if (isQuestionable(injury)) { impact.points -= 1; impact.notes.push('🏥 ' + playerName + ' (RB1) questionable (-1 pt)'); }
        }
    }
    if (olStartersOut >= 2) impact.points -= 3;
    if (impact.points < -11) impact.points = -11;
    return impact;
}

function listedInjuries(teamName, injuries) {
    const rows = ((injuries && injuries[teamName]) || []).slice(0, 3);
    return rows.map((injury) => ({
        name: injury.athlete && injury.athlete.displayName || 'Unknown',
        position: injury.athlete && injury.athlete.position || 'N/A',
        status: injury.status || 'Injured',
        comment: injury.longComment ? String(injury.longComment).slice(0, 420) : ''
    }));
}

function buildBreakdown(input) {
    const {
        homeTeam, awayTeam, homeScore, awayScore, winner,
        leagueStats, injuries, qualityWins, eloRatings, week, weather, includeInjuries
    } = input;
    if (!leagueStats || !leagueStats.teams || !leagueStats.rankings) return null;
    const homeStats = leagueStats.teams[homeTeam];
    const awayStats = leagueStats.teams[awayTeam];
    const homeRankings = leagueStats.rankings[homeTeam];
    const awayRankings = leagueStats.rankings[awayTeam];
    if (!homeStats || !awayStats || !homeRankings || !awayRankings) return null;

    const calculations = [];
    const edges = [];
    const baseAway = (awayStats.offensiveRating + homeStats.defensiveRating) / 2;
    const baseHome = (homeStats.offensiveRating + awayStats.defensiveRating) / 2;
    calculations.push('Efficiency Rating Formula:');
    calculations.push(awayTeam + ' base: (' + awayStats.offensiveRating.toFixed(1) + ' OFF + ' + homeStats.defensiveRating.toFixed(1) + ' DEF allowed) / 2 = ' + baseAway.toFixed(1));
    calculations.push(homeTeam + ' base: (' + homeStats.offensiveRating.toFixed(1) + ' OFF + ' + awayStats.defensiveRating.toFixed(1) + ' DEF allowed) / 2 = ' + baseHome.toFixed(1));
    calculations.push('Home field advantage: +2.5 pts to ' + homeTeam);

    let rushWeight = 1;
    let passWeight = 1;
    if (weather) {
        if (weather.snow) { rushWeight = 2; passWeight = 0.4; calculations.push('Snow weather: Rush ×2.0, Pass ×0.4'); }
        else if (weather.rain > 0.5) { rushWeight = 1.5; passWeight = 0.7; calculations.push('Rain: Rush ×1.5, Pass ×0.7'); }
        if (weather.windSpeed > 20) { passWeight *= 0.5; calculations.push('High winds (' + weather.windSpeed + 'mph): Pass ×0.5'); }
    }

    function matchup(offTeam, offRank, defTeam, defRank, label, weight) {
        if (!offRank || !defRank) return;
        const gap = defRank - offRank;
        if (Math.abs(gap) <= 5) return;
        const advantage = gap * 0.15 * weight;
        calculations.push(offTeam + ' #' + offRank + ' ' + label + ' O vs ' + defTeam + ' #' + defRank + ' ' + label + ' D: ' + fmt(advantage) + ' pts');
        if (Math.abs(gap) > 10) {
            const favored = gap > 0 ? offTeam : defTeam;
            edges.push(favored + ' ' + label + ' matchup advantage (#' + Math.min(offRank, defRank) + ' vs #' + Math.max(offRank, defRank) + ')');
        }
    }
    matchup(homeTeam, homeRankings.rushOffRank, awayTeam, awayRankings.rushDefRank, 'rush', rushWeight);
    matchup(homeTeam, homeRankings.passOffRank, awayTeam, awayRankings.passDefRank, 'pass', passWeight);
    matchup(awayTeam, awayRankings.rushOffRank, homeTeam, homeRankings.rushDefRank, 'rush', rushWeight);
    matchup(awayTeam, awayRankings.passOffRank, homeTeam, homeRankings.passDefRank, 'pass', passWeight);

    if (homeStats.thirdDownPct > 45) calculations.push(homeTeam + ' 3rd down efficiency (' + homeStats.thirdDownPct.toFixed(1) + '%): +1.5 pts');
    else if (homeStats.thirdDownPct < 35) calculations.push(homeTeam + ' poor 3rd down % (' + homeStats.thirdDownPct.toFixed(1) + '%): -1.5 pts');
    if (awayStats.thirdDownPct > 45) calculations.push(awayTeam + ' 3rd down efficiency (' + awayStats.thirdDownPct.toFixed(1) + '%): +1.5 pts');
    else if (awayStats.thirdDownPct < 35) calculations.push(awayTeam + ' poor 3rd down % (' + awayStats.thirdDownPct.toFixed(1) + '%): -1.5 pts');

    if (homeStats.redZonePct > 60) calculations.push(homeTeam + ' red zone efficiency (' + homeStats.redZonePct.toFixed(1) + '%): +1.5 pts');
    else if (homeStats.redZonePct < 45) calculations.push(homeTeam + ' poor red zone % (' + homeStats.redZonePct.toFixed(1) + '%): -1.5 pts');
    if (awayStats.redZonePct > 60) calculations.push(awayTeam + ' red zone efficiency (' + awayStats.redZonePct.toFixed(1) + '%): +1.5 pts');
    else if (awayStats.redZonePct < 45) calculations.push(awayTeam + ' poor red zone % (' + awayStats.redZonePct.toFixed(1) + '%): -1.5 pts');

    const homeSackDiff = (awayStats.sacksTakenPG || 0) - (homeStats.sacksAllowedPG || 0);
    const awaySackDiff = (homeStats.sacksTakenPG || 0) - (awayStats.sacksAllowedPG || 0);
    if (homeSackDiff > 1) calculations.push(homeTeam + ' pass rush advantage (sack diff +' + homeSackDiff.toFixed(1) + '): +1 pt');
    else if (homeSackDiff < -1) calculations.push(awayTeam + ' O-line advantage (sack diff ' + homeSackDiff.toFixed(1) + '): -1 pt to ' + homeTeam);
    if (awaySackDiff > 1) calculations.push(awayTeam + ' pass rush advantage (sack diff +' + awaySackDiff.toFixed(1) + '): +1 pt');
    else if (awaySackDiff < -1) calculations.push(homeTeam + ' O-line advantage (sack diff ' + awaySackDiff.toFixed(1) + '): -1 pt to ' + awayTeam);

    if (includeInjuries !== false && injuries) {
        const homeImpact = analyzeInjuryImpact(homeTeam, injuries);
        const awayImpact = analyzeInjuryImpact(awayTeam, injuries);
        homeImpact.notes.forEach((note) => calculations.push(homeTeam + ': ' + note));
        awayImpact.notes.forEach((note) => calculations.push(awayTeam + ': ' + note));
    }

    if ((week || 0) >= 12 && qualityWins && qualityWins[homeTeam] && qualityWins[awayTeam]) {
        const homeQW = qualityWins[homeTeam];
        const awayQW = qualityWins[awayTeam];
        if (homeQW.total >= 5 && awayQW.total >= 5) {
            const diffAdvantage = homeQW.differential - awayQW.differential;
            const allDiffs = Object.values(qualityWins).map((qw) => qw.differential);
            const diffRange = Math.max(...allDiffs) - Math.min(...allDiffs);
            if (diffRange > 0 && diffAdvantage !== 0) {
                const bonus = (diffAdvantage / diffRange) * 3;
                const lead = bonus > 0 ? homeTeam : awayTeam;
                const other = bonus > 0 ? awayTeam : homeTeam;
                const leadQW = bonus > 0 ? homeQW : awayQW;
                const otherQW = bonus > 0 ? awayQW : homeQW;
                calculations.push('Quality wins: ' + lead + ' (' + leadQW.wins + '-' + leadQW.losses + ' vs .500+) vs ' + other + ' (' + otherQW.wins + '-' + otherQW.losses + ' vs .500+): ' + fmt(bonus) + ' pts');
                if (Math.abs(bonus) >= 2) edges.push(lead + ' proven vs quality opponents');
            }
        }
    }

    if (eloRatings && eloRatings[homeTeam] && eloRatings[awayTeam]) {
        calculations.push('Elo Ratings: ' + homeTeam + ' ' + eloRatings[homeTeam] + ' vs ' + awayTeam + ' ' + eloRatings[awayTeam]);
    }

    const picked = winner || (homeScore >= awayScore ? homeTeam : awayTeam);
    const margin = Math.abs(Number(homeScore) - Number(awayScore));
    const winnerStats = picked === homeTeam ? homeStats : awayStats;
    return {
        summary: [
            picked + ' by ' + margin + ' points',
            picked + ' averages ' + winnerStats.offensiveRating.toFixed(1) + ' ppg'
        ],
        calculations,
        edges,
        injuries: includeInjuries === false ? { home: [], away: [] } : {
            home: listedInjuries(homeTeam, injuries),
            away: listedInjuries(awayTeam, injuries)
        }
    };
}

module.exports = { buildBreakdown };
