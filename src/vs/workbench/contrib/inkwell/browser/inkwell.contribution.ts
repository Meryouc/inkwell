/*---------------------------------------------------------------------------------------------
 *  Inkwell core customizations.
 *
 *  Workbench contribution that runs after restore and reshapes the default
 *  UI for writers:
 *    - Moves dev view containers (SCM, Debug, Extensions, Remote, Testing)
 *      out of the primary activity bar to the auxiliary bar so they remain
 *      reachable but stop dominating the chrome by default.
 *--------------------------------------------------------------------------------------------*/

import { Disposable } from '../../../../base/common/lifecycle.js';
import { IViewDescriptorService, ViewContainerLocation } from '../../../common/views.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';

const DEMOTED_VIEW_CONTAINERS: readonly string[] = [
	'workbench.view.scm',
	'workbench.view.debug',
	'workbench.view.extensions',
	'workbench.view.remote',
	'workbench.view.testing',
];

class InkwellLayoutContribution extends Disposable implements IWorkbenchContribution {
	static readonly ID = 'workbench.contrib.inkwellLayout';

	constructor(
		@IViewDescriptorService viewDescriptorService: IViewDescriptorService
	) {
		super();
		for (const id of DEMOTED_VIEW_CONTAINERS) {
			const container = viewDescriptorService.getViewContainerById(id);
			if (!container) {
				continue;
			}
			try {
				viewDescriptorService.moveViewContainerToLocation(container, ViewContainerLocation.AuxiliaryBar, undefined, 'inkwell');
			} catch {
				// Best-effort: never crash startup if move fails.
			}
		}
	}
}

registerWorkbenchContribution2(InkwellLayoutContribution.ID, InkwellLayoutContribution, WorkbenchPhase.AfterRestored);
