import { create } from 'zustand'

interface CubitectState {
  base64Schematic: string | null; 
  isGenerating: boolean;
  setBase64Schematic: (schematic: string) => void;
  setIsGenerating: (status: boolean) => void;
}

export const useCubitectStore = create<CubitectState>((set) => ({
  base64Schematic: null,
  isGenerating: false,
  setBase64Schematic: (schematic) => set({ base64Schematic: schematic }),
  setIsGenerating: (status) => set({ isGenerating: status }),
}))