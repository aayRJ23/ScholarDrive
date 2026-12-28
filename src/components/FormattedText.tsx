import React from 'react';
import { StyleProp, Text, TextStyle } from 'react-native';

/**
 * Lightweight zero-dependency formatter for AI chat responses.
 * Turns raw markdown (**bold**, *italic*, `code`, leading "* " / "- " / "# " lines)
 * into clean native React Native typography — zero ugly raw asterisks!
 */
export function FormattedText({
  text,
  baseStyle,
  boldColor,
  codeBg,
  codeColor,
}: {
  text: string;
  baseStyle?: StyleProp<TextStyle>;
  boldColor?: string;
  codeBg?: string;
  codeColor?: string;
}) {
  const lines = (text || '').replace(/\r\n/g, '\n').split('\n');

  const renderInline = (line: string, lineIdx: number): React.ReactNode[] => {
    const tokens: React.ReactNode[] = [];
    // Matches **bold**, __bold__, *italic*, or `code`
    const regex = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*\s][^*]*\*)/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    let partIdx = 0;

    while ((match = regex.exec(line)) !== null) {
      if (match.index > lastIndex) {
        tokens.push(line.slice(lastIndex, match.index));
      }
      const raw = match[0];
      if ((raw.startsWith('**') && raw.endsWith('**')) || (raw.startsWith('__') && raw.endsWith('__'))) {
        tokens.push(
          <Text
            key={`l${lineIdx}_b${partIdx++}`}
            style={[{ fontWeight: '800' }, boldColor ? { color: boldColor } : undefined]}
          >
            {raw.slice(2, -2)}
          </Text>
        );
      } else if (raw.startsWith('`') && raw.endsWith('`')) {
        tokens.push(
          <Text
            key={`l${lineIdx}_c${partIdx++}`}
            style={{
              fontWeight: '700',
              fontSize: 12.2,
              backgroundColor: codeBg || 'rgba(148,163,184,0.18)',
              color: codeColor || boldColor,
            }}
          >
            {` ${raw.slice(1, -1)} `}
          </Text>
        );
      } else if (raw.startsWith('*') && raw.endsWith('*')) {
        tokens.push(
          <Text key={`l${lineIdx}_i${partIdx++}`} style={{ fontStyle: 'italic' }}>
            {raw.slice(1, -1)}
          </Text>
        );
      }
      lastIndex = regex.lastIndex;
    }

    if (lastIndex < line.length) {
      tokens.push(line.slice(lastIndex));
    }

    return tokens.map((tok, i) =>
      typeof tok === 'string' ? tok.replace(/\*\*/g, '').replace(/(^|\s)\*(\s|$)/g, '$1$2') : tok
    );
  };

  return (
    <Text selectable style={baseStyle}>
      {lines.map((rawLine, idx) => {
        let displayLine = rawLine;
        let isHeading = false;
        let isBullet = false;

        if (/^\s*#{1,4}\s+/.test(displayLine)) {
          displayLine = displayLine.replace(/^\s*#{1,4}\s+/, '');
          isHeading = true;
        } else if (/^\s*[-*•]\s+/.test(displayLine)) {
          displayLine = displayLine.replace(/^\s*[-*•]\s+/, '• ');
          isBullet = true;
        }

        const isLast = idx === lines.length - 1;
        return (
          <Text
            key={`line_${idx}`}
            style={
              isHeading
                ? [{ fontWeight: '800' }, boldColor ? { color: boldColor } : undefined]
                : isBullet
                  ? undefined
                  : undefined
            }
          >
            {renderInline(displayLine, idx)}
            {isLast ? '' : '\n'}
          </Text>
        );
      })}
    </Text>
  );
}
