// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {ERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/token/ERC7984/extensions/ERC7984ERC20Wrapper.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @notice Confidential hUSD: an ERC-7984 token with encrypted balances, 1:1 backed by hUSD.
/// Shield = wrap hUSD into cHUSD. Unshield = unwrap back to public hUSD.
contract ConfidentialHackUSD is ZamaBscConfig, ERC7984ERC20Wrapper {
    constructor(IERC20 hUSD)
        ERC7984("Confidential Hackathon USD", "cHUSD", "")
        ERC7984ERC20Wrapper(hUSD)
    {}
}
