import type { ImageSourcePropType } from 'react-native';

import type { CropCode } from './cropCatalog';

/**
 * Bundled crop images (assets/crops, 512px JPEG squares, AI-generated as one matching set on an off-white
 * background). Metro needs literal require() paths, so each one is listed.
 */
export const cropImages: Record<CropCode, ImageSourcePropType> = {
  paddy: require('../../assets/crops/paddy.jpg'),
  maize: require('../../assets/crops/maize.jpg'),
  jowar: require('../../assets/crops/jowar.jpg'),
  cotton: require('../../assets/crops/cotton.jpg'),
  sugarcane: require('../../assets/crops/sugarcane.jpg'),
  banana: require('../../assets/crops/banana.jpg'),
  mango: require('../../assets/crops/mango.jpg'),
  groundnut: require('../../assets/crops/groundnut.jpg'),
  castor: require('../../assets/crops/castor.jpg'),
  oil_palm: require('../../assets/crops/oil_palm.jpg'),
  sunflower: require('../../assets/crops/sunflower.jpg'),
  bengal_gram: require('../../assets/crops/bengal_gram.jpg'),
  black_gram: require('../../assets/crops/black_gram.jpg'),
  green_gram: require('../../assets/crops/green_gram.jpg'),
  red_gram: require('../../assets/crops/red_gram.jpg'),
  chilli: require('../../assets/crops/chilli.jpg'),
  turmeric: require('../../assets/crops/turmeric.jpg'),
  onion: require('../../assets/crops/onion.jpg'),
  tomato: require('../../assets/crops/tomato.jpg'),
  // Free public-domain / CC0 photos (assets/crops/SOURCES.md), cropped to the same 512px squares.
  arecanut: require('../../assets/crops/arecanut.jpg'),
  ber: require('../../assets/crops/ber.jpg'),
  black_pepper: require('../../assets/crops/black_pepper.jpg'),
  cashew: require('../../assets/crops/cashew.jpg'),
  cocoa: require('../../assets/crops/cocoa.jpg'),
  coconut: require('../../assets/crops/coconut.jpg'),
  dragon_fruit: require('../../assets/crops/dragon_fruit.jpg'),
  flowers: require('../../assets/crops/flowers.jpg'),
  foxtail_millet: require('../../assets/crops/foxtail_millet.jpg'),
  green_manure: require('../../assets/crops/green_manure.jpg'),
  guava: require('../../assets/crops/guava.jpg'),
  lemon: require('../../assets/crops/lemon.jpg'),
  papaya: require('../../assets/crops/papaya.jpg'),
  sesame: require('../../assets/crops/sesame.jpg'),
  sweet_lime: require('../../assets/crops/sweet_lime.jpg'),
  vegetables: require('../../assets/crops/vegetables.jpg'),
};
