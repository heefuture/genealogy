export function generationLetters(text: string, start: string): { letter: string; generation: string }[] {
    const letters = Array.from(text).filter((char) => !/[\s、，,。；;]/u.test(char));
    const startText = start.trim();
    const startGeneration = Number(startText);
    return letters.map((letter, index) => ({
        letter,
        generation: startText === '' ? '' : `${startGeneration + index} 世`,
    }));
}
