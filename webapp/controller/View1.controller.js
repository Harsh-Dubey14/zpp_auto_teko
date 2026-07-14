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
    "sap/m/SelectDialog",
    "sap/m/StandardListItem",
    "sap/m/MessageToast"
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
    SelectDialog,
    StandardListItem,
    MessageToast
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

          selectedCount: 0,
          hasSelection: false,
          selectedAction: "",

          message: {
            visible: false,
            text: "",
            type: "Information"
          }
        });

        this.getView().setModel(oViewModel, "view");
      },
      async onSearch() {
        const oViewModel = this.getView().getModel("view");
        const sPlant = (oViewModel.getProperty("/plant") || "").trim();
        const aLotNumbers = this.byId("lotNoInput")
          .getTokens()
          .map((oToken) => oToken.getKey().trim())
          .filter(Boolean);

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
      onActionSelect(oEvent) {
        const oButton = oEvent.getSource();
        const sAction = oButton.data("action");

        this.getView()
          .getModel("view")
          .setProperty("/selectedAction", oButton.getPressed() ? sAction : "");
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
          oViewModel.setProperty("/message", {
            visible: true,
            text: "The production-order action could not be posted. Please try again.",
            type: "Error"
          });
        } finally {
          this.getView().setBusy(false);
        }
      },
      async _postProductionOrderAction(sAction, aSelectedItems) {
        const mActionEndpoints = {
          TECO: "MassCompleteTechnically",
          REVOKE_TECO: "MassRevokeTechnicalCompletion",
          CLOSE: "MassCloseProductionOrder",
          REVOKE_CLOSE: "MassRevokeProductionOrderClose"
        };
        const sActionName = mActionEndpoints[sAction];

        if (!sActionName) {
          throw new Error(`Unsupported action: ${sAction}`);
        }

        const sServiceUrl = this.getView().getModel().getServiceUrl();
        const sToken = await this._fetchCsrfToken(sServiceUrl);
        const sNamespace =
          "com.sap.gateway.srvd_a2x.zsd_act_teko.v0001";
        const sUrl = `${sServiceUrl}ProductionOrderAction/${sNamespace}.${sActionName}`;
        const aPayloadItems = aSelectedItems.map((oItem) => ({
          Plant: oItem.Plant,
          LotNumber: oItem.LotNumber,
          StyleName: oItem.StyleName,
          ProductionOrder: oItem.ProductionOrder,
          Material: oItem.Material,
          MaterialDescription: oItem.MaterialDescription,
          SalesOrder: oItem.SalesOrder,
          SalesOrderItem: oItem.SalesOrderItem,
          OrderQuantity: oItem.OrderQuantity,
          DeliveredQuantity: oItem.DeliveredQuantity,
          TechnicalCompletionDate: oItem.TechnicalCompletionDate || null
        }));
        const oResponse = await fetch(sUrl, {
          method: "POST",
          credentials: "same-origin",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            "X-CSRF-Token": sToken
          },
          body: JSON.stringify({
            _Items: aPayloadItems
          })
        });

        if (!oResponse.ok) {
          throw new Error(
            `Production Order action failed with status ${oResponse.status}`
          );
        }

        return oResponse.status === 204 ? {} : oResponse.json();
      },
      async _fetchCsrfToken(sServiceUrl) {
        const oResponse = await fetch(sServiceUrl, {
          credentials: "same-origin",
          headers: {
            Accept: "application/json",
            "X-CSRF-Token": "Fetch"
          }
        });
        const sToken = oResponse.headers.get("X-CSRF-Token");

        if (!oResponse.ok || !sToken) {
          throw new Error("Unable to fetch CSRF token");
        }

        return sToken;
      },
      _showActionResult(oResult) {
        const iSuccess = Number(oResult.SuccessCount || 0);
        const iErrors = Number(oResult.ErrorCount || 0);
        const iSkipped = Number(oResult.SkippedCount || 0);
        const iTotal = Number(
          oResult.TotalOrders || iSuccess + iErrors + iSkipped
        );
        const sText = `${iSuccess} of ${iTotal} production orders succeeded; ${iErrors} failed; ${iSkipped} skipped.`;

        this.getView()
          .getModel("view")
          .setProperty("/message", {
            visible: true,
            text: sText,
            type: iErrors > 0 ? "Warning" : "Success"
          });
      },
      onCancel() {
        const oViewModel = this.getView().getModel("view");

        this.byId("productionOrderTable").removeSelections(true);
        oViewModel.setProperty("/selectedCount", 0);
        oViewModel.setProperty("/hasSelection", false);
        oViewModel.setProperty("/selectedAction", "");
      },
      onCloseMessage() {
        this.getView().getModel("view").setProperty("/message/visible", false);
      },
      // =============================================================
      // LOT NUMBER SUGGESTION SELECTED
      // =============================================================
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
      }, // =============================================================
      // MANUAL LOT NUMBER ENTRY
      // =============================================================
      onLotSubmit(oEvent) {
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

        if (!sLotNo) {
          return;
        }

        this._addLotToken(sLotNo);

        oMultiInput.setValue("");

        oMultiInput.setValueState("None");

        this._syncLotTokens();
      }, // =============================================================
      // LOT TOKEN UPDATE
      // =============================================================
      onLotTokenUpdate() {
        setTimeout(() => {
          this._syncLotTokens();
        }, 0);
      }, // =============================================================
      // OPEN LOT NUMBER VALUE HELP
      // =============================================================
      async onLotValueHelp() {
        const sPlant = (
          this.getView().getModel("view").getProperty("/plant") || ""
        ).trim();

        // =========================================================
        // PLANT REQUIRED
        // =========================================================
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

        try {
          await this._loadLotValueHelp(sPlant);

          const oBinding = this._oLotDialog.getBinding("items");

          this._applyLotDialogFilter(oBinding, sCurrentValue);
          this._oLotDialog.open();
        } catch {
          MessageToast.show("Unable to load Lot Numbers");
        }
      }, // =============================================================
      // CREATE LOT NUMBER VALUE HELP
      // =============================================================
      _createLotValueHelp() {
        this._oLotDialog = new SelectDialog({
          title: "Select Lot Numbers",

          multiSelect: true,

          rememberSelections: false,

          noDataText: "No Lot Numbers found",

          search: this.onLotVHSearch.bind(this),

          liveChange: this.onLotVHSearch.bind(this),

          confirm: this.onLotVHConfirm.bind(this),

          cancel: () => {
            this._oLotDialog.close();
          }
        });

        this._oLotDialog.setModel(
          new JSONModel({
            items: []
          }),
          "lotVH"
        );

        this._oLotDialog.bindAggregation("items", {
          path: "lotVH>/items",

          templateShareable: false,

          template: new StandardListItem({
            title: "{lotVH>Lot_no}",

            description: {
              path: "lotVH>plant",
              formatter: (sPlant) => {
                return `Plant ${sPlant}`;
              }
            }
          })
        });

        this.getView().addDependent(this._oLotDialog);
      }, // =============================================================
      async _loadLotValueHelp(sPlant) {
        const sServiceUrl = this.getView().getModel().getServiceUrl();
        const sFilter = `plant eq '${sPlant.replace(/'/g, "''")}'`;
        const sUrl = `${sServiceUrl}Lot_no_vh?$filter=${encodeURIComponent(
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
            `Lot Number request failed with status ${oResponse.status}`
          );
        }

        const oData = await oResponse.json();
        const aLots = Array.isArray(oData.value) ? oData.value : [];

        this._oLotDialog.getModel("lotVH").setProperty("/items", aLots);
      },
      _applyLotDialogFilter(oBinding, sValue) {
        if (!oBinding) {
          return;
        }

        oBinding.filter(
          sValue
            ? [new Filter("Lot_no", FilterOperator.Contains, sValue)]
            : [],
          FilterType.Application
        );
      },
      // =============================================================
      // LOT VALUE HELP SEARCH
      // =============================================================
      onLotVHSearch(oEvent) {
        const sValue = (oEvent.getParameter("value") || "").trim();

        const oBinding = oEvent.getSource().getBinding("items");

        this._applyLotDialogFilter(oBinding, sValue);
      }, // =============================================================
      // LOT VALUE HELP CONFIRM
      // =============================================================
      onLotVHConfirm(oEvent) {
        const aSelectedItems = oEvent.getParameter("selectedItems") || [];

        aSelectedItems.forEach((oItem) => {
          const oContext = oItem.getBindingContext("lotVH");

          if (!oContext) {
            return;
          }

          const oLot = oContext.getObject();

          this._addLotToken(oLot.Lot_no);
        });

        this._syncLotTokens();
      }, // =============================================================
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

      // ADD LOT TOKEN
      // =============================================================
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
      }, // =============================================================
      // SYNC LOT TOKENS
      // =============================================================
      _syncLotTokens() {
        const aLotNumbers = this.byId("lotNoInput")
          .getTokens()
          .map((oToken) => oToken.getKey());

        this.getView().getModel("view").setProperty("/lotNumbers", aLotNumbers);
      }, // =============================================================
      // CLEAR LOT SELECTION
      // =============================================================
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
              width: "24rem",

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

        this._oPlantDialog = new Dialog({
          title: "Select Plant",

          contentWidth: "50rem",

          contentHeight: "32rem",

          resizable: true,

          draggable: true,

          stretchOnPhone: true,

          content: [
            new VBox({
              width: "100%",

              items: [oFilterArea, oTable]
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
      // =============================================================
      // LOT NUMBER LIVE SUGGESTION
      //
      // FILTER:
      // PLANT = SELECTED PLANT
      // AND
      // LOT NO CONTAINS USER INPUT
      // =============================================================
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
