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

import XcastApi from '../src/api/XcastApi';
import AppApi from '../src/api/AppApi.js';
import { GLOBALS } from './Config/Config.js';
import AppController from './AppController.js';
import { ThunderError } from './api/ThunderError.js';

const appApi = new AppApi();
let instance = null;

const DIAL_APPS = {
  "YouTube": {
    id: "com.rdkcentral.youtube",
    cors: ".youtube.com",
  },
  "Netflix": {
    id: "com.rdkcentral.Netflix",
    cors: ".netflix.com",
  }
};

function dialIntent(action, data) {
  return JSON.stringify({
    action,
    context: {
      source: "DIAL",
    },
    data,
  });
}

export default class DIALManager {
  /**
   * @returns {DIALManager}
   */
  static get() {
    // create instance for dial manager.and return
    if (instance === null) {
      instance = new DIALManager();
    }

    return instance;
  }

  /** @private */
  appController = AppController.get();
  /** @private */
  xcastApi = new XcastApi();
  /** @private */
  started = false;

  /** @private */
  constructor() {
    const DEBUG = false;

    const PREFIX = "DIALManager: ";
    const debug = (fnc, ...args) => {
      fnc(PREFIX + args.join(" - "));
    };

    this.ERR = debug.bind(null, console.error);
    this.WARN = debug.bind(null, console.warn);

    if (DEBUG) {
      this.INFO = debug.bind(null, console.info);
      this.LOG = debug.bind(null, console.log);
    } else {
      this.INFO = this.LOG = () => { };
    }
  }

  /**
   * @param {string} applicationName
   * @param {import('./AppController.js').AppState} appControllerState
   */
  // tha application state is set based on appcontroller state.
  async setApplicationState(applicationName, appControllerState) {
    let state = 'stopped';

    switch (appControllerState) {
      case undefined:
      case 'APP_STATE_UNLOADED':
      case 'APP_STATE_LOADING':
      case 'APP_STATE_INITIALIZING':
        break;
      case 'APP_STATE_ACTIVE':
        state = 'running';
        break;
      case 'APP_STATE_PAUSED':
      case 'APP_STATE_SUSPENDED':
      case 'APP_STATE_HIBERNATED':
        state = 'suspended';
        break;
      case 'APP_STATE_TERMINATING':
        break;
      default:
        this.ERR(`Received invalid state: ${appControllerState} for ${applicationName}`);
        break;
    }

    // it contains current state of the app along with app name
    const appState = {
      applicationName,
      state,
      applicationId: "",
    };

    this.LOG(`Set ${applicationName} state to ${state}`);

    try {
      // get current status of the app state.
      const status = await this.xcastApi.setApplicationState(appState);
      if (status == false) {
        throw new Error("Got false");
      }
    } catch (err) {
      this.ERR(`setApplicationState() failed ${err}`);
    }
  }

  /**
   * @returns {Promise<any>}
   */
  // main intialisation of DIAL support,it is called from app.js file
  // it is called in init state,it triggers whenever the app is started.
  // @param {boolean} legacyMode - Indicates whether to use legacy mode for DIAL initialization using xcast APIs alone.
  async start(legacyMode = false) {
    // if legacyMode = false means it uses appaction and intent-based DIAL initialization.
    this.LOG(`Starting DIALManager with legacyMode = ${legacyMode}`);
    if (this.started) {
      throw new Error("DIALManager already started!");
    }

    this.started = true;

    if (legacyMode) {
      await this.activateXcast(legacyMode);
      this.registerXcastListeners();
    }

    await this.configureFriendlyName();

    await this.enableDiscovery();

    await this.configureStandby();

    await this.registerDialApplications();

    this.registerLifecycleListener();

    this.INFO("DIALManager.start() completed");
  }

  async activateXcast(legacyMode) {
    if (!legacyMode) {
    }
    if (!await this.xcastApi.activate()) {
        throw new Error("XcastApi activation failed");
    }
  }

  async configureFriendlyName() {

    const serialNumber = await appApi.getSerialNumber().catch(() => "") || "DefaultSLNO";
    const model = await this.xcastApi.getModelName().catch(() => "") || ("RDK" + GLOBALS.deviceType);
    const friendlyName = appApi.getUserFriendlyName() ||
      (model + (serialNumber.length < 6 ? serialNumber : serialNumber.slice(-6)));

    this.LOG(`Set friendly name to: ${friendlyName}`);
      await appApi.setFriendlyName(friendlyName).catch(err => {
      const terr = new ThunderError(`appApi.setFriendlyName(${friendlyName})`, err);
      this.ERR(`DIALManager.start() ${terr}`);
      });
  }

  async enableDiscovery() {
    await this.xcastApi.setEnabled(true).then(() =>
            {
              GLOBALS.LocalDeviceDiscoveryStatus = true;
            }
            ).catch(err => {
            GLOBALS.LocalDeviceDiscoveryStatus = false;
            const terr = new ThunderError(
                    `xcastApi.setEnabled(true)`,
                    err
                );

            this.ERR(`DIALManager.enableDiscovery() ${terr}`);
        });
  }

  async configureStandby() {
    await this.xcastApi
        .setStandbyBehavior("active")
        .catch(err => {
            const terr =
                new ThunderError(
                    `xcastApi.setStandbyBehavior("active")`,
                    err
                );

            this.ERR(
                `DIALManager.configureStandby() ${terr}`
            );
        });
  }

  async registerDialApplications() {

    const params = {
        applications: []
    };

    for (const appName in DIAL_APPS) {
        try {
            const app =DIAL_APPS[appName];

            if (await this.appController.isPackageInstalled(app.id)) {
                params.applications.push({
                    name: appName,
                    cors: app.cors
                });
            }
        } catch (err) {
            this.ERR(
                `registerDialApplications(): ${err}`
            );
        }
    }

    this.INFO(`Register DIAL apps: ${JSON.stringify(params)}`);

    await this.xcastApi
        .registerApplications(params)
        .catch(err => {
            const terr =
                new ThunderError(
                    `xcastApi.registerApplications()`,
                    err
                );
            this.ERR(
                `registerDialApplications(): ${terr}`
            );
        });
  }

  registerLifecycleListener() {
    this.appController.addAppLifecycleStateListener((id, state) => {
                for (const appName in DIAL_APPS) {
                    const app = DIAL_APPS[appName];

                  if (id === app.id) {
                      this.setApplicationState(appName, state);
                  }
                }
            });
  }

  /**
   * @private
   * @param {string} event
   * @param {any} notification
   * @returns {Promise<any>}
   */
  async handleXcastEvent(event, notification) {
    this.INFO(`${event}: ${JSON.stringify(notification)}`);

    const desc = DIAL_APPS[notification.applicationName];
    if (!desc) {
      this.INFO(`${event}: ${JSON.stringify(notification.applicationName)} is not supported.`);
      return;
    }

    try {
      switch (event) {
        case 'onApplicationLaunchRequest': {
          const intent = dialIntent("launch", {
            dialPayload: notification.strPayLoad,
            additionalDataUrl: notification.strAddDataUrl,
          });
          const isActive = this.appController.getAppLifecycleState(desc.id) === 'APP_STATE_ACTIVE';
        if (isActive) {
        await this.appController.sendIntent(desc.id, intent);
        } else {
        await this.appController.launch(desc.id, intent);
        }
          break;
        }
        case 'onApplicationHideRequest':
          await this.appController.close(desc.id);
          break;
        case 'onApplicationResumeRequest':
          if (this.appController.getAppLifecycleState(desc.id) !== 'APP_STATE_ACTIVE') {
            await this.appController.launch(desc.id);
          }
          break;
        case 'onApplicationStopRequest':
          await this.appController.terminate(desc.id);
          break;
        case 'onApplicationStateRequest':
          await this.setApplicationState(notification.applicationName, this.appController.getAppLifecycleState(desc.id));
          break;
      }
    } catch (err) {
      this.ERR(`${event}: ${err}`);
    }
  }

  /** @private */
  registerXcastListeners() {
    this.xcastApi.registerEvent('onApplicationLaunchRequest', async notification => {
      await this.handleXcastEvent('onApplicationLaunchRequest', notification);
    });

    this.xcastApi.registerEvent('onApplicationHideRequest', async notification => {
      await this.handleXcastEvent('onApplicationHideRequest', notification);
    });

    this.xcastApi.registerEvent('onApplicationResumeRequest', async notification => {
      await this.handleXcastEvent('onApplicationResumeRequest', notification);
    });

    this.xcastApi.registerEvent('onApplicationStopRequest', async notification => {
      await this.handleXcastEvent('onApplicationStopRequest', notification);
    });

    this.xcastApi.registerEvent('onApplicationStateRequest', async notification => {
      await this.handleXcastEvent('onApplicationStateRequest', notification);
    });
  }
}
