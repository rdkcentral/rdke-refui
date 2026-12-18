/**
 * If not stated otherwise in this file or this component's LICENSE
 * file the following copyright and licenses apply:
 *
 * Copyright 2026 RDK Management
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 **/

import { GLOBALS, CONFIG } from './Config/Config.js';
import { ThunderError } from './api/ThunderError.js';
import AppActionApi from './api/AppActionApis.js';

const ActionType = {
    ACTION_APP_LAUNCH: 'org.rdk.app.launch',
    ACTION_METRICS_SEND: 'org.rdk.app.metrics.send',
    ACTION_WATCHHISTORY_SEND: 'org.rdk.app.watchhistory.send',
    ACTION_DAB_REQUEST: 'org.rdk.dab.request',
    ACTION_APITOKEN_SET: 'org.rdk.app.apitoken.set',
    ACTION_SIGNEDIN_SET: 'org.rdk.app.signedin.set',
    ACTION_IDENTIFIER_SET: 'org.rdk.app.identifier.set'
};

/*
// Action Format:
{
actionType: "" // mandatory,
actionData: {} // optional,
actionContext: "" // optional
}

Action Types based formats:
    ACTION_APP_LAUNCH: requests HomeApp to launch an app
{
    "actionType": "org.rdk.app.launch" // mandatory,
    "actionData": {
        "appId": "BBCSounds" // mandatory,
        "intent": { // mandatory
            "action": "entity",
            "data": {
                "entityId": "ABC123"
            }
        }
    },
    "actionContext": "{\"schema\":\"campaign/1.0\",\"payload\":{\"campaign_id\":\"123456\",\"placement_id\":\"12390113146247302414\",\"asset_id\":\"12049621954250482415\"}}"
}

    ACTION_METRICS_SEND: requests the Home App to send an metrics to the back office for a particular app
{
    "actionType": "org.rdk.app.metrics.send",
    "actionData": {
		"appId": "hayu" // mandatory,
		"fireboltMethod": "Metrics.error" // mandatory,
		"environment": "prod" // optional: prod/dev/test,
		"timestamp": 1785308400011 // mandatory,
 		"payload": { // mandatory
  			"type":"media",
  			"code":"17904",
 			"description": "Media not found",
  			"visible": true,
  			"agePolicy": "app:child"
		}
    }
}
    ACTION_WATCHHISTORY_SEND: requests the Home App to send a watch history from an App to the back office
{
    "actionType": "org.rdk.app.watchhistory.send" // mandatory,
    "actionData": {
		"appId": "iPlayer" // mandatory,
	  	"entityId": "abc1234xzy" // mandatory,
  		"progress": 0.95,
  		"completed": true,
  		"watchedOn": "2026-06-23T18:25:43.511Z",
  		"agePolicy": "app:child"
	}
}
    ACTION_DAB_REQUEST: requests the Home App to process a DAB Request Operation
{
    "actionType": "org.rdk.dab.request" // mandatory,
    "actionData": {
	  	"topic": "applications/install" // mandatory,
  		"correlationData": "abc123" // mandatory,
  		"payload": { // mandatory
   			"appId": "YouTube",
   			"url": "http://192.168.2.108/app/youtube",
   			"format": "wgt"
		}
    }
}
    ACTION_APITOKEN_SET: 'org.rdk.app.apitoken.set'
    ACTION_SIGNEDIN_SET: 'org.rdk.app.signedin.set'
    ACTION_IDENTIFIER_SET: 'org.rdk.app.identifier.set'

 */

class AppActionManager {
    static _instance = null;
    constructor() {
        if (AppActionManager._instance) {
            return AppActionManager._instance;
        }
        this.enableDebug = true;
        this.callsign = 'org.rdk.AppActions';
        this.logtag = 'AppActionMgr: ';
        this.AppActionApi = AppActionApi.getInstance();
        this.INFO = (this.enableDebug ? console.info : () => {});
        this.LOG = (this.enableDebug ? console.log : () => {});
        this.ERR = console.error;
        this.WARN = console.warn;
        this.eventListeners = {};
        AppActionManager._instance = this;
    }

    /* Private */
    static getInstance() {
        if (!AppActionManager._instance) {
            AppActionManager._instance = new AppActionManager();
        }
        return AppActionManager._instance;
    }

    /* Public */
    start() {
        this.LOG(this.logtag + 'starting');

        this.eventListeners['onActionStartRequest'] = (action) => {
            this.LOG(this.logtag + 'onActionStartRequest: ' + JSON.stringify(action));
            this._processAction(action);
        };

        this.AppActionApi.register(this.eventListeners);
    }

    /* Private */
    _processAction(action) {
        if (!action) {
            this.ERR(this.logtag + '_processAction: action is null or undefined');
            return;
        }

        const { actionType, actionData, actionContext } = action;

        if (!actionType) {
            this.ERR(this.logtag + '_processAction: actionType is mandatory');
            return;
        }

        this.LOG(this.logtag + '_processAction: actionType=' + actionType);

        switch (actionType) {
            case ActionType.ACTION_APP_LAUNCH:
                this._handleAppLaunch(actionData, actionContext);
                break;
            case ActionType.ACTION_METRICS_SEND:
                this._handleMetricsSend(actionData, actionContext);
                break;
            case ActionType.ACTION_WATCHHISTORY_SEND:
                this._handleWatchHistorySend(actionData, actionContext);
                break;
            case ActionType.ACTION_DAB_REQUEST:
                this._handleDABRequest(actionData, actionContext);
                break;
            case ActionType.ACTION_APITOKEN_SET:
                this._handleAPITokenSet(actionData, actionContext);
                break;
            case ActionType.ACTION_SIGNEDIN_SET:
                this._handleSignedInSet(actionData, actionContext);
                break;
            case ActionType.ACTION_IDENTIFIER_SET:
                this._handleIdentifierSet(actionData, actionContext);
                break;
            default:
                this.WARN(this.logtag + '_processAction: unknown actionType=' + actionType);
        }
    }

    _handleAppLaunch(actionData, actionContext) {
        this.LOG(this.logtag + '_handleAppLaunch: ' + JSON.stringify(actionData));
        switch (actionData.appId.toLowerCase()) {
            case 'com.rdkcentral.youtube':
                // TODO: Handle app1 launch
                break;
            case 'com.rdkcentral.netflix':
                // TODO: Handle app2 launch
                break;
            default:
                this.WARN(this.logtag + '_handleAppLaunch: unknown appId=' + actionData.appId);
        }
    }

    _handleMetricsSend(actionData, actionContext) {
        this.LOG(this.logtag + '_handleMetricsSend: ' + JSON.stringify(actionData));
        // TODO: Delegate to metrics handler
    }

    _handleWatchHistorySend(actionData, actionContext) {
        this.LOG(this.logtag + '_handleWatchHistorySend: ' + JSON.stringify(actionData));
        // TODO: Delegate to watch history handler
    }

    _handleDABRequest(actionData, actionContext) {
        this.LOG(this.logtag + '_handleDABRequest: ' + JSON.stringify(actionData));
        // TODO: Delegate to DABManager for processing
    }

    _handleAPITokenSet(actionData, actionContext) {
        this.LOG(this.logtag + '_handleAPITokenSet: ' + JSON.stringify(actionData));
        // TODO: Handle API token set action
    }

    _handleSignedInSet(actionData, actionContext) {
        this.LOG(this.logtag + '_handleSignedInSet: ' + JSON.stringify(actionData));
        // TODO: Handle signed in state set action
    }

    _handleIdentifierSet(actionData, actionContext) {
        this.LOG(this.logtag + '_handleIdentifierSet: ' + JSON.stringify(actionData));
        // TODO: Handle identifier set action
    }
}

export default AppActionManager.getInstance();
