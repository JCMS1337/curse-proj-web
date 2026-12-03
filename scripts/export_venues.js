const fs = require('fs');
const path = require('path');

const seedSql = fs.readFileSync('D:/cpj/web/db/seed.sql', 'utf8');

// Parse sport types
const sportsMap = {
  1: { id: 1, name: 'Футбол', slug: 'football' },
  2: { id: 2, name: 'Баскетбол', slug: 'basketball' },
  3: { id: 3, name: 'Волейбол', slug: 'volleyball' },
  4: { id: 4, name: 'Универсальная площадка', slug: 'universal' },
  5: { id: 5, name: 'Легкая атлетика', slug: 'athletics' }
};

// Справочник районов и берегов (3НФ)
const districtsMap = {
  1: { name: 'Ленинский', bank: 'left' },
  2: { name: 'Кировский', bank: 'left' },
  3: { name: 'Советский', bank: 'left' },
  4: { name: 'Центральный', bank: 'right' },
  5: { name: 'Железнодорожный', bank: 'right' },
  6: { name: 'Заельцовский', bank: 'right' },
  7: { name: 'Калининский', bank: 'right' },
  8: { name: 'Дзержинский', bank: 'right' },
  9: { name: 'Октябрьский', bank: 'right' },
  10: { name: 'Первомайский', bank: 'right' }
};

// Match values in INSERT INTO venues
// Pattern: (id, 'name', 'address', district_id, lat, lon, sport_id, 'dim', 'surface', lighting, fence, 'desc', active)
const venueRegex = /\((\d+),\s*'([^']+)',\s*'([^']+)',\s*(\d+),\s*([0-9.]+),\s*([0-9.]+),\s*(\d+),\s*'([^']+)',\s*'([^']+)',\s*(true|false),\s*(true|false),\s*'([^']*)',\s*(true|false)\)/g;

let match;
const venues = [];
let imgCounters = { football: 0, basketball: 0, volleyball: 0, universal: 0, athletics: 0 };

while ((match = venueRegex.exec(seedSql)) !== null) {
  const districtId = parseInt(match[4], 10);
  const district = districtsMap[districtId] || { name: 'Центральный', bank: 'right' };
  const sportId = parseInt(match[7], 10);
  const sport = sportsMap[sportId] || { name: 'Спорт', slug: 'universal' };
  
  imgCounters[sport.slug] = (imgCounters[sport.slug] % 8) + 1;
  const imagePath = `file:///android_asset/images/${sport.slug}/${imgCounters[sport.slug]}.jpg`;

  venues.push({
    id: parseInt(match[1], 10),
    name: match[2],
    address: match[3],
    district: district.name,
    bank: district.bank,
    latitude: parseFloat(match[5]),
    longitude: parseFloat(match[6]),
    sportTypeId: sportId,
    sportName: sport.name,
    sportSlug: sport.slug,
    dimensions: match[8],
    surfaceType: match[9],
    hasLighting: match[10] === 'true',
    hasFence: match[11] === 'true',
    description: match[12],
    imageUrl: imagePath,
    workingHours: '08:00 - 22:00'
  });
}

console.log(`Parsed ${venues.length} venues.`);
fs.writeFileSync('D:/cpj/mobil/app/src/main/assets/demo_venues.json', JSON.stringify(venues, null, 2), 'utf8');
console.log('Saved to D:/cpj/mobil/app/src/main/assets/demo_venues.json');
