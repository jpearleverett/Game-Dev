import { useState, useEffect } from 'react';
import * as Font from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { Asset } from 'expo-asset';
import { WorkSans_400Regular } from '@expo-google-fonts/work-sans/400Regular';
import { WorkSans_400Regular_Italic } from '@expo-google-fonts/work-sans/400Regular_Italic';
import { WorkSans_500Medium } from '@expo-google-fonts/work-sans/500Medium';
import { WorkSans_600SemiBold } from '@expo-google-fonts/work-sans/600SemiBold';
import { WorkSans_700Bold } from '@expo-google-fonts/work-sans/700Bold';
import { PlayfairDisplay_400Regular } from '@expo-google-fonts/playfair-display/400Regular';
import { PlayfairDisplay_400Regular_Italic } from '@expo-google-fonts/playfair-display/400Regular_Italic';
import { PlayfairDisplay_600SemiBold } from '@expo-google-fonts/playfair-display/600SemiBold';
import { PlayfairDisplay_700Bold } from '@expo-google-fonts/playfair-display/700Bold';
import { CourierPrime_400Regular } from '@expo-google-fonts/courier-prime/400Regular';
import { CourierPrime_400Regular_Italic } from '@expo-google-fonts/courier-prime/400Regular_Italic';
import { CourierPrime_700Bold } from '@expo-google-fonts/courier-prime/700Bold';

// Gather critical assets that should be preloaded at boot (keep boot lightweight;
// Daily EvidenceBoard portraits load lazily when that screen opens).
const CRITICAL_IMAGES = [
  require('../../assets/comic/screens/splash_cover.jpg'),
  require('../../assets/comic/screens/desk_window.jpg'),
  require('../../assets/images/ui/backgrounds/noise-texture.png'),
  require('../../assets/images/ui/decorative/corner-ornament-tl.png'),
  require('../../assets/images/ui/decorative/corner-ornament-tr.png'),
  require('../../assets/images/ui/decorative/corner-ornament-bl.png'),
  require('../../assets/images/ui/decorative/corner-ornament-br.png'),
];

export default function useCachedResources() {
  const [isLoadingComplete, setLoadingComplete] = useState(false);

  // Load any resources or data that we need prior to rendering the app
  useEffect(() => {
    async function loadResourcesAndDataAsync() {
      try {
        SplashScreen.preventAutoHideAsync();

        // Load Fonts
        await Font.loadAsync({
          WorkSans_400Regular,
          WorkSans_400Regular_Italic,
          WorkSans_500Medium,
          WorkSans_600SemiBold,
          WorkSans_700Bold,
          PlayfairDisplay_400Regular,
          PlayfairDisplay_400Regular_Italic,
          PlayfairDisplay_600SemiBold,
          PlayfairDisplay_700Bold,
          CourierPrime_400Regular,
          CourierPrime_400Regular_Italic,
          CourierPrime_700Bold,
        });

        // Load Images
        const imageAssets = CRITICAL_IMAGES.map((image) => {
          return Asset.fromModule(image).downloadAsync();
        });

        await Promise.all([...imageAssets]);
      } catch (e) {
        // We might want to provide this error information to an error reporting service
        console.warn(e);
      } finally {
        setLoadingComplete(true);
        SplashScreen.hideAsync();
      }
    }

    loadResourcesAndDataAsync();
  }, []);

  return isLoadingComplete;
}
