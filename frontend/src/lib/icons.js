import { ChefHat, Laptop, Refrigerator, Search, Tv, Wind, Wrench } from 'lucide-react';

const ICONS = {
  refrigerator: Refrigerator,
  laptop: Laptop,
  wrench: Wrench,
  tv: Tv,
  wind: Wind,
  'chef-hat': ChefHat,
};

export function iconFor(name) {
  return ICONS[name] ?? Search;
}