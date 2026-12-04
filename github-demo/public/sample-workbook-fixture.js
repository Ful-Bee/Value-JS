"use strict";

/**
 * ValueJS 推荐演示样本（与 Core 红队自检 ExcelSheetWriter 同族，故意不用「空输入吐密钥」玩具哈希）。
 *
 * 保护面：
 * - 类方法 + 实例状态（this）
 * - 循环累加（世界驱动下常见：循环原生岛 + 部分 IR）
 * - 多条业务敏感字面量（表结构标签），静态 grep 不应直接命中
 * - 导出类，UMD/Node require 可直接替换运行
 *
 * 打包后自检期望（Node）：
 *   const W = require("./protected.umd.js");
 *   new W().computeChecksum([2, 3, 5])
 *     === "WORKSHEET_XML_TAG_ALPHA|WORKBOOK_REL_TAG_BETA|641"
 */
class WorkbookIntegrityReporter {
  constructor() {
    this.sheetMime = "VND_OPENXML_SPREADSHEET_SECRET";
    this._schemaRev = 3;
  }

  /** 对行数据做校验和并拼接表头令牌（循环在源里，易触发 carve / effect） */
  computeChecksum(rows) {
    let acc = 0;
    for (let i = 0; i < rows.length; i++) {
      acc = (acc * 17 + (rows[i] | 0)) | 0;
    }
    return this.composeHeader(acc);
  }

  composeHeader(colCount) {
    const worksheetTag = "WORKSHEET_XML_TAG_ALPHA";
    const workbookRel = "WORKBOOK_REL_TAG_BETA";
    const fingerprint = String((colCount + 7) | 0);
    return worksheetTag + "|" + workbookRel + "|" + fingerprint;
  }

  writeFooter(rowCount) {
    const footer = "SHARED_STRINGS_FOOTER_GAMMA";
    return footer + ":" + String((rowCount * 5 + 3) | 0);
  }

  describe() {
    return {
      mime: this.sheetMime,
      schemaRev: this._schemaRev,
      sample: this.computeChecksum([1, 2, 3]),
    };
  }
}

module.exports = WorkbookIntegrityReporter;