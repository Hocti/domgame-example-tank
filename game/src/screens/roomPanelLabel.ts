import { ControllerId } from 'controlwrap';
import { hintGlyphCtx, hintPlayerIndex, renderKeyText } from 'domgameui';
import { t } from '../i18n';
import { tapped } from './labels';

/** "Players", with the button that opens the room panel on the device in use. */
export function roomPanelLabel(index: number = hintPlayerIndex()): unknown[] {
	const key = tapped(index) ? '' : ControllerId.isGamepad(index) ? '%info% ' : '%nextTab% ';
	return renderKeyText(`${key}${t('Players')}`, hintGlyphCtx(index));
}
