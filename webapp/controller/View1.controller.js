/* global Promise */
sap.ui.define(
  [
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "sap/ui/model/FilterType",
    "sap/m/Dialog",
    "sap/m/VBox",
    "sap/m/HBox",
    "sap/m/Label",
    "sap/m/Input",
    "sap/m/Table",
    "sap/m/Column",
    "sap/m/ColumnListItem",
    "sap/m/Text",
    "sap/m/Button",
    "sap/m/Token",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/m/ScrollContainer",
    "sap/ui/core/ResizeHandler",
    "sap/ui/Device"
  ],
  (
    Controller,
    JSONModel,
    Filter,
    FilterOperator,
    FilterType,
    Dialog,
    VBox,
    HBox,
    Label,
    Input,
    Table,
    Column,
    ColumnListItem,
    Text,
    Button,
    Token,
    MessageToast,
    MessageBox,
    ScrollContainer,
    ResizeHandler,
    Device
  ) => {
    "use strict";

    return Controller.extend("zppautoteko.controller.View1", {
      onInit() {
        const oViewModel = new JSONModel({
          plant: "",
          plantName: "",

          lotNumbers: [],

          items: [],
          itemsCount: 0,
          hasSearched: false,

          selectedCount: 0,
          hasSelection: false,
          selectedAction: "",

          authorizationLoaded: false,
          authorization: {
            release: false,
            teco: false,
            reverseTeco: false,
            close: false,
            revokeClose: false
          },

          message: {
            visible: false,
            text: "",
            type: "Information"
          }
        });

        this.getView().setModel(oViewModel, "view");
        this._loadUserAuthorization();
        this.getView().setModel(
          new JSONModel({
            isDesktop: Device.system.desktop
          }),
          "device"
        );
      },

      async _loadUserAuthorization() {
        const oViewModel = this.getView().getModel("view");
        const sAuthorizationUrl =
          "/sap/opu/odata4/sap/zsb_lot_teko/srvd_a2x/sap/zsd_act_teko/0001/user_auth";

        try {
          const oResponse = await fetch(sAuthorizationUrl, {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store",
            headers: {
              Accept: "application/json"
            }
          });

          if (!oResponse.ok) {
            throw new Error(
              `Authorization request failed with status ${oResponse.status}`
            );
          }

          const oData = await oResponse.json();
          const oAuthorization = Array.isArray(oData.value)
            ? oData.value[0]
            : oData;

          if (!oAuthorization || oAuthorization.status !== "SUCCESS") {
            throw new Error("Authorization details were not returned");
          }

          oViewModel.setProperty("/authorization", {
            release: oAuthorization.release_ord === true,
            teco: oAuthorization.teco === true,
            reverseTeco: oAuthorization.reverse_teco === true,
            close: oAuthorization.close_ind === true,
            revokeClose: oAuthorization.revoke_close === true
          });
          oViewModel.setProperty("/authorizationLoaded", true);
        } catch {
          oViewModel.setProperty("/authorization", {
            release: false,
            teco: false,
            reverseTeco: false,
            close: false,
            revokeClose: false
          });
          oViewModel.setProperty("/authorizationLoaded", true);
        }
      },

      onAfterRendering() {
        if (!this._sPageResizeHandlerId) {
          this._sPageResizeHandlerId = ResizeHandler.register(
            this.byId("productionOrderPage"),
            this._updateTableViewport.bind(this)
          );
        }
        if (!this._bViewportResizeHandlerAttached) {
          Device.resize.attachHandler(this._updateTableViewport, this);
          this._bViewportResizeHandlerAttached = true;
        }
        this._updateTableViewport();
      },

      onExit() {
        if (this._sPageResizeHandlerId) {
          ResizeHandler.deregister(this._sPageResizeHandlerId);
          this._sPageResizeHandlerId = null;
        }
        if (this._bViewportResizeHandlerAttached) {
          Device.resize.detachHandler(this._updateTableViewport, this);
          this._bViewportResizeHandlerAttached = false;
        }

        (this._aViewportUpdateTimers || []).forEach(clearTimeout);
        clearTimeout(this._iLotVHFilterTimer);
      },

      onPageStateChange() {
        (this._aViewportUpdateTimers || []).forEach(clearTimeout);
        this._aViewportUpdateTimers = [0, 200, 400].map((iDelay) =>
          setTimeout(() => this._updateTableViewport(), iDelay)
        );
      },

      _updateTableViewport() {
        const oScrollContainer = this.byId("productionOrderScroll");
        const oScrollDomRef = oScrollContainer?.getDomRef();

        if (!oScrollDomRef) {
          return;
        }

        const iBottomGap = 16;
        const iAvailableHeight =
          Device.resize.height -
          oScrollDomRef.getBoundingClientRect().top -
          iBottomGap;

        oScrollContainer.setHeight(`${Math.max(160, iAvailableHeight)}px`);
      },

      async onSearch() {
        const oViewModel = this.getView().getModel("view");
        const sPlant = (oViewModel.getProperty("/plant") || "").trim();
        const aLotNumbers = this.byId("lotNoInput")
          .getTokens()
          .map((oToken) => oToken.getKey().trim())
          .filter(Boolean);

        if (!sPlant && aLotNumbers.length === 0) {
          oViewModel.setProperty("/items", []);
          oViewModel.setProperty("/itemsCount", 0);
          oViewModel.setProperty("/hasSearched", false);
          oViewModel.setProperty("/selectedCount", 0);
          oViewModel.setProperty("/hasSelection", false);
          oViewModel.setProperty("/selectedAction", "");
          oViewModel.setProperty("/message", {
            visible: false,
            text: "",
            type: "Information"
          });
          this.byId("productionOrderTable").removeSelections(true);
          this.byId("plantInput").setValueState("None");
          this.byId("lotNoInput").setValueState("None");
          return;
        }

        if (!sPlant) {
          this.byId("plantInput").setValueState("Error");
          this.byId("plantInput").setValueStateText("Select Plant first");
          MessageToast.show("Select Plant first");
          return;
        }

        if (aLotNumbers.length === 0) {
          this.byId("lotNoInput").setValueState("Error");
          this.byId("lotNoInput").setValueStateText(
            "Select at least one Lot Number"
          );
          MessageToast.show("Select at least one Lot Number");
          return;
        }

        this.byId("plantInput").setValueState("None");
        this.byId("lotNoInput").setValueState("None");
        this.getView().setBusy(true);

        try {
          const aItems = await this._loadProductionOrderItems(
            sPlant,
            aLotNumbers
          );

          oViewModel.setProperty("/items", aItems);
          oViewModel.setProperty("/itemsCount", aItems.length);
          oViewModel.setProperty("/hasSearched", true);
          oViewModel.setProperty("/selectedCount", 0);
          oViewModel.setProperty("/hasSelection", false);
          oViewModel.setProperty("/selectedAction", "");
          this.byId("productionOrderTable").removeSelections(true);
          oViewModel.setProperty("/message", {
            visible: aItems.length === 0,
            text: "No production orders found for the selected Plant and Lot Numbers",
            type: "Information"
          });
        } catch {
          oViewModel.setProperty("/items", []);
          oViewModel.setProperty("/itemsCount", 0);
          oViewModel.setProperty("/hasSearched", true);
          oViewModel.setProperty("/message", {
            visible: true,
            text: "Unable to fetch production orders. Please try again.",
            type: "Error"
          });
        } finally {
          this.getView().setBusy(false);
        }
      },
      async _loadProductionOrderItems(sPlant, aLotNumbers) {
        const fnEscapeODataString = (sValue) => sValue.replace(/'/g, "''");
        const sPlantFilter = `Plant eq '${fnEscapeODataString(sPlant)}'`;
        const sLotFilter = aLotNumbers
          .map(
            (sLotNumber) =>
              `LotNumber eq '${fnEscapeODataString(sLotNumber)}'`
          )
          .join(" or ");
        const sFilter = `${sPlantFilter} and (${sLotFilter})`;
        const sServiceUrl = this.getView().getModel().getServiceUrl();
        const sUrl = `${sServiceUrl}ProductionOrderItems?$filter=${encodeURIComponent(
          sFilter
        )}`;
        const oResponse = await fetch(sUrl, {
          credentials: "same-origin",
          headers: {
            Accept: "application/json"
          }
        });

        if (!oResponse.ok) {
          throw new Error(
            `Production Order request failed with status ${oResponse.status}`
          );
        }

        const oData = await oResponse.json();

        if (Array.isArray(oData.value)) {
          return oData.value;
        }

        return oData && oData.ProductionOrder ? [oData] : [];
      },
      onClearFilters() {
        const oViewModel = this.getView().getModel("view");
        const oTable = this.byId("productionOrderTable");

        oViewModel.setProperty("/plant", "");
        oViewModel.setProperty("/plantName", "");
        oViewModel.setProperty("/items", []);
        oViewModel.setProperty("/itemsCount", 0);
        oViewModel.setProperty("/hasSearched", false);
        oViewModel.setProperty("/selectedCount", 0);
        oViewModel.setProperty("/hasSelection", false);
        oViewModel.setProperty("/selectedAction", "");
        oViewModel.setProperty("/message", {
          visible: false,
          text: "",
          type: "Information"
        });

        this.byId("plantInput").setValueState("None");
        this._clearLotSelection();
        oTable.removeSelections(true);

        if (this._oLotDialog) {
          this._oSelectedLotNumbers = new Set();
          this.byId("lotVHTable").removeSelections(true);
          this._oLotDialog.getModel("lotVH").setProperty("/items", []);
        }
      },
      onSelectionChange() {
        const iSelectedCount = this.byId("productionOrderTable")
          .getSelectedItems()
          .length;
        const oViewModel = this.getView().getModel("view");

        oViewModel.setProperty("/selectedCount", iSelectedCount);
        oViewModel.setProperty("/hasSelection", iSelectedCount > 0);

        if (iSelectedCount === 0) {
          oViewModel.setProperty("/selectedAction", "");
        }
      },
      async onActionSelect(oEvent) {
        const oButton = oEvent.getSource();
        const sAction = oButton.data("action");
        const oViewModel = this.getView().getModel("view");
        const mRequiredPermission = {
          RELEASE: "release",
          TECO: "teco",
          REVOKE_TECO: "reverseTeco",
          CLOSE: "close",
          REVOKE_CLOSE: "revokeClose"
        };
        const sRequiredPermission = mRequiredPermission[sAction];

        if (
          sRequiredPermission &&
          !oViewModel.getProperty(`/authorization/${sRequiredPermission}`)
        ) {
          MessageToast.show("You are not authorized to perform this action");
          return;
        }

        const iSelectedCount = this.byId("productionOrderTable")
          .getSelectedItems()
          .length;
        const bConfirmed = await this._confirmProductionOrderAction(
          sAction,
          iSelectedCount
        );

        if (!bConfirmed) {
          return;
        }

        oViewModel.setProperty("/selectedAction", sAction);
        await this.onSubmit();
      },
      _confirmProductionOrderAction(sAction, iSelectedCount) {
        const mActionText = {
          RELEASE: "release",
          TECO: "technically complete",
          REVOKE_TECO: "revoke technical completion for",
          CLOSE: "close",
          REVOKE_CLOSE: "revoke closure for"
        };
        const sActionText = mActionText[sAction] || "process";
        const sOrderText =
          iSelectedCount === 1
            ? "the selected production order"
            : `the ${iSelectedCount} selected production orders`;

        return new Promise((resolve) => {
          MessageBox.confirm(
            `Do you want to ${sActionText} ${sOrderText}?`,
            {
              title: "Confirm Action",
              actions: [MessageBox.Action.YES, MessageBox.Action.CANCEL],
              emphasizedAction: MessageBox.Action.YES,
              onClose: (sSelectedAction) => {
                resolve(sSelectedAction === MessageBox.Action.YES);
              }
            }
          );
        });
      },
      async onSubmit() {
        const oViewModel = this.getView().getModel("view");
        const sAction = oViewModel.getProperty("/selectedAction");
        const aSelectedItems = this.byId("productionOrderTable")
          .getSelectedItems()
          .map((oItem) => oItem.getBindingContext("view").getObject());

        if (!sAction || aSelectedItems.length === 0) {
          MessageToast.show("Select production orders and an action first");
          return;
        }

        this.getView().setBusy(true);

        try {
          const oResult = await this._postProductionOrderAction(
            sAction,
            aSelectedItems
          );

          await this.onSearch();
          this._showActionResult(oResult);
        } catch {
          MessageBox.error(
            "The production-order action could not be completed. Please try again.",
            {
              title: "Action Failed"
            }
          );
        } finally {
          this.getView().setBusy(false);
        }
      },
      async _postProductionOrderAction(sAction, aSelectedItems) {
        const mActionEndpoints = {
          RELEASE: "MassReleaseProductionOrder",
          TECO: "MassCompleteTechnically",
          REVOKE_TECO: "MassRevokeTechnicalCompletion",
          CLOSE: "MassCloseProductionOrder",
          REVOKE_CLOSE: "MassRevokeProductionOrderClose"
        };
        const sActionName = mActionEndpoints[sAction];

        if (!sActionName) {
          throw new Error(`Unsupported action: ${sAction}`);
        }

        const sNamespace =
          "com.sap.gateway.srvd_a2x.zsd_act_teko.v0001";
        const aPayloadItems = aSelectedItems.map((oItem) => ({
          Plant: oItem.Plant,
          LotNumber: oItem.LotNumber,
          StyleName: oItem.StyleName,
          ProductionOrder: oItem.ProductionOrder,
          Material: oItem.Material,
          MaterialDescription: oItem.MaterialDescription,
          SalesOrder: oItem.SalesOrder,
          SalesOrderItem: oItem.SalesOrderItem,
          OrderQuantity: Number(oItem.OrderQuantity).toFixed(3),
          DeliveredQuantity: Number(oItem.DeliveredQuantity).toFixed(3),
          TechnicalCompletionDate: oItem.TechnicalCompletionDate || null
        }));
        const oModel = this.getView().getModel();
        const sActionPath =
          `/ProductionOrderAction/${sNamespace}.${sActionName}(...)`;
        const oActionBinding = oModel.bindContext(sActionPath);

        oActionBinding.setParameter("_Items", aPayloadItems);
        await oActionBinding.execute("$direct");

        const oResultContext = oActionBinding.getBoundContext();

        return oResultContext ? oResultContext.getObject() : {};
      },
      _showActionResult(oResult) {
        const iSuccess = Number(oResult.SuccessCount || 0);
        const iErrors = Number(oResult.ErrorCount || 0);
        const iSkipped = Number(oResult.SkippedCount || 0);
        const aResults = Array.isArray(oResult._Items) ? oResult._Items : [];
        const iTotal = Number(
          oResult.TotalOrders || iSuccess + iErrors + iSkipped
        );
        const sText = `${iSuccess} of ${iTotal} production orders succeeded; ${iErrors} failed; ${iSkipped} skipped.`;
        const sViewDetailsAction = "View Details";
        const oMessageBoxSettings = {
          title:
            iErrors > 0 || iSkipped > 0
              ? "Action Completed with Issues"
              : "Action Completed",
          actions:
            aResults.length > 0
              ? [sViewDetailsAction, MessageBox.Action.OK]
              : [MessageBox.Action.OK],
          emphasizedAction: MessageBox.Action.OK,
          onClose: (sAction) => {
            if (sAction === sViewDetailsAction) {
              this._showActionResultDetails(aResults);
            }
          }
        };

        if (iErrors > 0 || iSkipped > 0) {
          MessageBox.warning(sText, oMessageBoxSettings);
        } else {
          MessageBox.success(sText, oMessageBoxSettings);
        }
      },
      _showActionResultDetails(aResults) {
        const oDetailsTable = new Table({
          width: "100%",
          growing: true,
          growingThreshold: 50,
          noDataText: "No response details available",
          columns: [
            new Column({
              width: "12rem",
              header: new Text({ text: "Production Order" })
            }),
            new Column({
              width: "8rem",
              header: new Text({ text: "Status" })
            }),
            new Column({
              header: new Text({ text: "Message" })
            })
          ]
        });

        oDetailsTable.setModel(new JSONModel({ items: aResults }), "details");
        oDetailsTable.bindItems({
          path: "details>/items",
          templateShareable: false,
          template: new ColumnListItem({
            cells: [
              new Text({ text: "{details>ProductionOrder}" }),
              new Text({ text: "{details>Status}" }),
              new Text({ text: "{details>Message}", wrapping: true })
            ]
          })
        });

        const oDetailsDialog = new Dialog({
          title: "Action Response Details",
          contentWidth: "60rem",
          contentHeight: "30rem",
          stretchOnPhone: true,
          resizable: true,
          draggable: true,
          content: [oDetailsTable],
          endButton: new Button({
            text: "Close",
            press: () => oDetailsDialog.close()
          }),
          afterClose: () => oDetailsDialog.destroy()
        });

        this.getView().addDependent(oDetailsDialog);
        oDetailsDialog.open();
      },
      onCancel() {
        this.onClearFilters();
      },
      onCloseMessage() {
        this.getView().getModel("view").setProperty("/message/visible", false);
      },
    
      onLotSuggestionSelected(oEvent) {
        const oSelectedItem = oEvent.getParameter("selectedItem");

        if (!oSelectedItem) {
          return;
        }

        const oContext = oSelectedItem.getBindingContext();

        if (!oContext) {
          return;
        }

        const oLot = oContext.getObject();

        const sLotNo = oLot.Lot_no;

        if (!sLotNo) {
          return;
        }

        this._addLotToken(sLotNo);

        const oMultiInput = this.byId("lotNoInput");

        oMultiInput.setValue("");

        this._syncLotTokens();
      }, 
      async onLotSubmit(oEvent) {
        const sPlant = (
          this.getView().getModel("view").getProperty("/plant") || ""
        ).trim();

        const oMultiInput = oEvent.getSource();

        if (!sPlant) {
          oMultiInput.setValueState("Error");

          oMultiInput.setValueStateText("Select Plant first");

          MessageToast.show("Select Plant first");

          return;
        }

        const sLotNo = (oEvent.getParameter("value") || "").trim();

        if (sLotNo) {
          this._addLotToken(sLotNo);
          oMultiInput.setValue("");
          oMultiInput.setValueState("None");
          this._syncLotTokens();
        }

        await this.onSearch();
      }, 
      onLotTokenUpdate() {
        setTimeout(() => {
          this._syncLotTokens();
        }, 0);
      }, 
      async onLotValueHelp() {
        const sPlant = (
          this.getView().getModel("view").getProperty("/plant") || ""
        ).trim();

        
        if (!sPlant) {
          this.byId("plantInput").setValueState("Error");

          this.byId("plantInput").setValueStateText("Select Plant first");

          MessageToast.show("Select Plant first");

          return;
        }

        if (!this._oLotDialog) {
          this._createLotValueHelp();
        }

        const oLotInput = this.byId("lotNoInput");

        const sCurrentValue = (oLotInput.getValue() || "").trim();

        this._oSelectedLotNumbers = new Set(
          oLotInput.getTokens().map((oToken) => oToken.getKey())
        );
        this.byId("lotVHLotFilter").setValue(sCurrentValue);
        this.byId("lotVHStyleFilter").setValue("");

        try {
          await this._loadLotValueHelp(sPlant, sCurrentValue, "");
          this._oLotDialog.open();
          this._restoreLotDialogSelections();
        } catch (oError) {
          MessageBox.error(oError.message || "Unable to load Lot Numbers", {
            title: "Lot Number Request Failed"
          });
        }
      }, 
      _createLotValueHelp() {
        const oLotFilter = new Input(this.createId("lotVHLotFilter"), {
          width: "100%",
          placeholder: "Search Lot Number",
          liveChange: this.onLotVHFilter.bind(this)
        });
        const oStyleFilter = new Input(this.createId("lotVHStyleFilter"), {
          width: "100%",
          placeholder: "Search Style",
          liveChange: this.onLotVHFilter.bind(this)
        });
        const oTable = new Table(this.createId("lotVHTable"), {
          width: "100%",
          mode: "MultiSelect",
          includeItemInSelection: true,
          rememberSelections: true,
          growing: true,
          growingScrollToLoad: true,
          growingThreshold: 50,
          noDataText: "No Lot Numbers found",
          selectionChange: this._onLotVHSelectionChange.bind(this),
          updateFinished: this._restoreLotDialogSelections.bind(this),
          columns: [
            new Column({
              width: "14rem",
              header: new Text({ text: "Lot Number" })
            }),
            new Column({
              header: new Text({ text: "Style" })
            })
          ]
        });

        oTable.bindItems({
          path: "lotVH>/items",
          templateShareable: false,
          template: new ColumnListItem({
            cells: [
              new Text({ text: "{lotVH>Lot_no}", wrapping: false }),
              new Text({ text: "{lotVH>style}" })
            ]
          })
        });
        const oFilterArea = new HBox({
          width: "100%",
          wrap: "Wrap",
          alignItems: "End",
          items: [
            new VBox({
              width: "14rem",
              items: [
                new Label({ text: "Lot Number", labelFor: oLotFilter }),
                oLotFilter
              ]
            }).addStyleClass("sapUiSmallMarginEnd"),
            new VBox({
              width: "20rem",
              items: [
                new Label({ text: "Style", labelFor: oStyleFilter }),
                oStyleFilter
              ]
            })
          ]
        }).addStyleClass("sapUiSmallMarginBottom");
        const oTableScrollContainer = new ScrollContainer({
          width: "100%",
          height: "23rem",
          vertical: true,
          horizontal: false,
          content: [oTable]
        });

        this._oLotDialog = new Dialog({
          title: "Select Lot Numbers",
          contentWidth: "40rem",
          contentHeight: "29rem",
          verticalScrolling: false,
          resizable: true,
          draggable: true,
          stretchOnPhone: true,
          content: [
            new VBox({
              width: "100%",
              items: [oFilterArea, oTableScrollContainer]
            }).addStyleClass("sapUiSmallMargin")
          ],
          buttons: [
            new Button({
              text: "Select",
              type: "Emphasized",
              press: this.onLotVHConfirm.bind(this)
            }),
            new Button({
              text: "Clear Selection",
              icon: "sap-icon://clear-filter",
              press: this.onLotVHClearSelection.bind(this)
            }),
            new Button({
              text: "Cancel",
              press: () => this._oLotDialog.close()
            })
          ]
        });

        this._oLotDialog.attachBrowserEvent(
          "keydown",
          this._onLotVHKeyDown.bind(this)
        );

        this._oLotDialog.setModel(new JSONModel({ items: [] }), "lotVH");
        this.getView().addDependent(this._oLotDialog);
      }, 
      _onLotVHKeyDown(oEvent) {
        if (
          oEvent.key !== "Enter" ||
          (this._oSelectedLotNumbers || new Set()).size === 0
        ) {
          return;
        }

        oEvent.preventDefault();
        oEvent.stopPropagation();
        this.onLotVHConfirm();
      },
      _restoreLotDialogSelections() {
        const oSelectedLotNumbers = this._oSelectedLotNumbers || new Set();

        this.byId("lotVHTable").getItems().forEach((oItem) => {
          const oContext = oItem.getBindingContext("lotVH");
          const sLotNumber = oContext && oContext.getProperty("Lot_no");

          oItem.setSelected(oSelectedLotNumbers.has(sLotNumber));
        });
      },
      async _loadLotValueHelp(sPlant, sLotNumber, sStyle) {
        const fnEscapeODataString = (sValue) =>
          String(sValue || "").replace(/'/g, "''");
        const aFilterParts = [
          `plant eq '${fnEscapeODataString(sPlant)}'`
        ];

        if (sLotNumber) {
          aFilterParts.push(
            `contains(Lot_no,'${fnEscapeODataString(sLotNumber)}')`
          );
        }

        if (sStyle) {
          aFilterParts.push(
            `contains(style,'${fnEscapeODataString(sStyle)}')`
          );
        }

        const iRequestSequence = (this._iLotVHRequestSequence || 0) + 1;
        this._iLotVHRequestSequence = iRequestSequence;
        const sServiceUrl = this.getView().getModel().getServiceUrl();
        const oQuery = new URLSearchParams({
          $filter: aFilterParts.join(" and "),
          $select: "plant,Lot_no,style",
          $top: "200"
        });
        const oResponse = await fetch(
          `${sServiceUrl}Lot_no_vh?${oQuery.toString()}`,
          {
            credentials: "same-origin",
            headers: { Accept: "application/json" }
          }
        );

        if (!oResponse.ok) {
          let sBackendMessage = "";

          try {
            const oErrorData = await oResponse.json();
            sBackendMessage =
              oErrorData.error?.message?.value ||
              oErrorData.error?.message ||
              oErrorData.Message ||
              oErrorData.message ||
              "";
          } catch {
            sBackendMessage = "";
          }

          throw new Error(
            sBackendMessage ||
              `Lot Number request failed with status ${oResponse.status}`
          );
        }

        const oData = await oResponse.json();

        if (iRequestSequence !== this._iLotVHRequestSequence) {
          return;
        }

        const aLots = Array.isArray(oData.value) ? oData.value : [];
        this._oLotDialog.getModel("lotVH").setProperty("/items", aLots);
        this._restoreLotDialogSelections();
      },
      _onLotVHSelectionChange(oEvent) {
        this._oSelectedLotNumbers ||= new Set();
        const aChangedItems = oEvent.getParameter("listItems") || [
          oEvent.getParameter("listItem")
        ];
        const bSelected = oEvent.getParameter("selected");
        let bLimitReached = false;

        aChangedItems.filter(Boolean).forEach((oListItem) => {
          const oContext = oListItem.getBindingContext("lotVH");
          const sLotNumber = oContext && oContext.getProperty("Lot_no");

          if (!sLotNumber) {
            return;
          }

          if (!bSelected) {
            this._oSelectedLotNumbers.delete(sLotNumber);
            return;
          }

          if (
            !this._oSelectedLotNumbers.has(sLotNumber) &&
            this._oSelectedLotNumbers.size >= 20
          ) {
            oListItem.setSelected(false);
            bLimitReached = true;
            return;
          }

          this._oSelectedLotNumbers.add(sLotNumber);
        });

        if (bLimitReached) {
          MessageToast.show("You can select a maximum of 20 Lot Numbers");
        }
      },
      onLotVHFilter() {
        clearTimeout(this._iLotVHFilterTimer);
        this._iLotVHFilterTimer = setTimeout(
          () => this._applyLotValueHelpFilters(),
          300
        );
      },
      async _applyLotValueHelpFilters() {
        const sPlant = (
          this.getView().getModel("view").getProperty("/plant") || ""
        ).trim();
        const sLotNumber = this.byId("lotVHLotFilter").getValue().trim();
        const sStyle = this.byId("lotVHStyleFilter").getValue().trim();
        try {
          this._oLotDialog.setBusy(true);
          await this._loadLotValueHelp(sPlant, sLotNumber, sStyle);
        } catch (oError) {
          MessageToast.show(oError.message || "Unable to search Lot Numbers");
        } finally {
          this._oLotDialog.setBusy(false);
        }
      },
      onLotVHClearSelection() {
        this._oSelectedLotNumbers = new Set();
        this.byId("lotVHTable").removeSelections(true);
      },
      onLotVHConfirm() {
        if ((this._oSelectedLotNumbers || new Set()).size > 20) {
          MessageToast.show("You can select a maximum of 20 Lot Numbers");
          return;
        }

        this.byId("lotNoInput").removeAllTokens();

        (this._oSelectedLotNumbers || new Set()).forEach((sLotNumber) =>
          this._addLotToken(sLotNumber)
        );

        this._syncLotTokens();
        this._oLotDialog.close();
      }, 
      _applyLotFilters(oBinding, sPlant, sValue) {
        if (!oBinding) {
          return;
        }

        const aFilters = [];

        if (sPlant) {
          aFilters.push(new Filter("plant", FilterOperator.EQ, sPlant));
        } else {
          aFilters.push(new Filter("plant", FilterOperator.EQ, "__NO_PLANT__"));
        }

        if (sValue) {
          aFilters.push(new Filter("Lot_no", FilterOperator.Contains, sValue));
        }

        const oFilter =
          aFilters.length > 1
            ? new Filter({
                filters: aFilters,
                and: true
              })
            : aFilters[0];

        oBinding.filter(oFilter, FilterType.Application);
      },

      _addLotToken(sLotNo) {
        const oMultiInput = this.byId("lotNoInput");

        const sNormalizedLotNo = (sLotNo || "").trim();

        if (!sNormalizedLotNo) {
          return;
        }

        if (sNormalizedLotNo.length > 20) {
          oMultiInput.setValueState("Error");
          oMultiInput.setValueStateText(
            "Lot Number cannot exceed 20 characters"
          );
          MessageToast.show("Lot Number cannot exceed 20 characters");
          return;
        }

        const bExists = oMultiInput
          .getTokens()
          .some((oToken) => oToken.getKey() === sNormalizedLotNo);

        if (bExists) {
          return;
        }

        oMultiInput.addToken(
          new Token({
            key: sNormalizedLotNo,
            text: sNormalizedLotNo
          })
        );

        oMultiInput.setValueState("None");
      },
      _syncLotTokens() {
        const aLotNumbers = this.byId("lotNoInput")
          .getTokens()
          .map((oToken) => oToken.getKey());

        this.getView().getModel("view").setProperty("/lotNumbers", aLotNumbers);
      }, 
      _clearLotSelection() {
        const oLotInput = this.byId("lotNoInput");

        if (oLotInput) {
          oLotInput.removeAllTokens();

          oLotInput.setValue("");

          oLotInput.setValueState("None");
        }

        this.getView().getModel("view").setProperty("/lotNumbers", []);

      },

      onPlantSuggest(oEvent) {
        const sValue = (oEvent.getParameter("suggestValue") || "").trim();

        const oInput = oEvent.getSource();

        const oBinding = oInput.getBinding("suggestionItems");

        if (!oBinding) {
          return;
        }

        if (!sValue) {
          oBinding.filter([], FilterType.Application);

          return;
        }

        const oFilter = new Filter({
          filters: [
            new Filter("Plant", FilterOperator.Contains, sValue),

            new Filter("PlantName", FilterOperator.Contains, sValue)
          ],

          and: false
        });

        oBinding.filter(oFilter, FilterType.Application);
      },

      onPlantSuggestionSelected(oEvent) {
        const oSelectedItem = oEvent.getParameter("selectedItem");

        if (!oSelectedItem) {
          return;
        }

        const oContext = oSelectedItem.getBindingContext();

        if (!oContext) {
          return;
        }

        const oPlant = oContext.getObject();

        const oViewModel = this.getView().getModel("view");

        const sOldPlant = oViewModel.getProperty("/plant");

        if (sOldPlant !== oPlant.Plant) {
          this._clearLotSelection();
        }

        oViewModel.setProperty("/plant", oPlant.Plant);

        oViewModel.setProperty("/plantName", oPlant.PlantName);

        this.byId("plantInput").setValueState("None");
      },

      onPlantValueHelp() {
        if (!this._oPlantDialog) {
          this._createPlantValueHelp();
        }

        this.byId("plantVHPlantFilter").setValue("");

        this.byId("plantVHNameFilter").setValue("");

        const oTable = this.byId("plantVHTable");

        const oBinding = oTable.getBinding("items");

        if (oBinding) {
          oBinding.filter([], FilterType.Application);
        }

        oTable.removeSelections(true);

        this._oPlantDialog.open();
      },

      _createPlantValueHelp() {
        const oPlantFilter = new Input(this.createId("plantVHPlantFilter"), {
          width: "100%",
          placeholder: "Search Plant",
          liveChange: this.onPlantVHFilter.bind(this)
        });
        const oPlantNameFilter = new Input(this.createId("plantVHNameFilter"), {
          width: "100%",
          placeholder: "Search Plant Name",
          liveChange: this.onPlantVHFilter.bind(this)
        });
        const oTable = new Table(this.createId("plantVHTable"), {
          width: "100%",

          mode: "SingleSelectMaster",

          includeItemInSelection: true,

          growing: true,

          growingThreshold: 50,

          noDataText: "No plants found",

          selectionChange: this.onPlantVHSelect.bind(this),

          columns: [
            new Column({
              width: "10rem",

              header: new Text({
                text: "Plant"
              })
            }),

            new Column({
              header: new Text({
                text: "Plant Name"
              })
            })
          ]
        });

        oTable.bindItems({
          path: "/plant_vh",

          templateShareable: false,

          template: new ColumnListItem({
            vAlign: "Middle",

            cells: [
              new Text({
                text: "{Plant}",
                wrapping: false
              }),

              new Text({
                text: "{PlantName}"
              })
            ]
          })
        });
        const oFilterArea = new HBox({
          width: "100%",

          wrap: "Wrap",

          items: [
            new VBox({
              width: "14rem",

              items: [
                new Label({
                  text: "Plant",
                  labelFor: oPlantFilter
                }),

                oPlantFilter
              ]
            }).addStyleClass("sapUiSmallMarginEnd"),

            new VBox({
              width: "20rem",

              items: [
                new Label({
                  text: "Plant Name",
                  labelFor: oPlantNameFilter
                }),

                oPlantNameFilter
              ]
            })
          ]
        }).addStyleClass("sapUiSmallMarginBottom");
        const oTableScrollContainer = new ScrollContainer({
          width: "100%",
          height: "23rem",
          vertical: true,
          horizontal: false,
          content: [oTable]
        });

        this._oPlantDialog = new Dialog({
          title: "Select Plant",

          contentWidth: "40rem",

          contentHeight: "29rem",

          verticalScrolling: false,

          resizable: true,

          draggable: true,

          stretchOnPhone: true,

          content: [
            new VBox({
              width: "100%",

              items: [oFilterArea, oTableScrollContainer]
            }).addStyleClass("sapUiSmallMargin")
          ],
          endButton: new Button({
            text: "Cancel",

            press: () => {
              this._oPlantDialog.close();
            }
          })
        });

        this.getView().addDependent(this._oPlantDialog);
      },

      onPlantVHFilter() {
        const sPlant = this.byId("plantVHPlantFilter").getValue().trim();

        const sPlantName = this.byId("plantVHNameFilter").getValue().trim();

        const aFilters = [];

        if (sPlant) {
          aFilters.push(new Filter("Plant", FilterOperator.Contains, sPlant));
        }

        if (sPlantName) {
          aFilters.push(
            new Filter("PlantName", FilterOperator.Contains, sPlantName)
          );
        }
        const oTable = this.byId("plantVHTable");

        const oBinding = oTable.getBinding("items");

        if (!oBinding) {
          return;
        }

        if (aFilters.length > 0) {
          const oFilter = new Filter({
            filters: aFilters,

            and: true
          });

          oBinding.filter(oFilter, FilterType.Application);
        } else {
          oBinding.filter([], FilterType.Application);
        }
      },
      onLotSuggest(oEvent) {
        const sPlant = (
          this.getView().getModel("view").getProperty("/plant") || ""
        ).trim();

        const sValue = (oEvent.getParameter("suggestValue") || "").trim();

        const oMultiInput = oEvent.getSource();

        const oBinding = oMultiInput.getBinding("suggestionItems");

        if (!oBinding) {
          return;
        }

        // =========================================================
        // PLANT REQUIRED
        // =========================================================
        if (!sPlant) {
          oBinding.filter(
            [new Filter("plant", FilterOperator.EQ, "__NO_PLANT__")],
            FilterType.Application
          );

          oMultiInput.setValueState("Error");

          oMultiInput.setValueStateText("Select Plant first");

          return;
        }

        oMultiInput.setValueState("None");

        this._applyLotFilters(oBinding, sPlant, sValue);
      },
      onPlantVHSelect(oEvent) {
        const oListItem = oEvent.getParameter("listItem");

        const bSelected = oEvent.getParameter("selected");

        if (!oListItem || !bSelected) {
          return;
        }

        const oContext = oListItem.getBindingContext();

        if (!oContext) {
          return;
        }

        const oPlant = oContext.getObject();

        const oViewModel = this.getView().getModel("view");

        oViewModel.setProperty("/plant", oPlant.Plant);

        oViewModel.setProperty("/plantName", oPlant.PlantName);

        this.byId("plantInput").setValueState("None");

        this._oPlantDialog.close();
      }
    });
  }
);
